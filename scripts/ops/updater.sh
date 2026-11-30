#!/bin/bash
# 主機上的更新程式（docs/OPERATIONS.md 第 21 節）：輪詢 api，看擁有者有沒有在網頁上按「升級」，有就在這台主機上升級。
# 不在容器裡、不碰 docker.sock：api 只傳達「要升到哪一版」，其他一切（說明檔、標籤的提交、映像檔的 digest）都由這支腳本自己向 GitHub 確認。
# 用法：bash scripts/ops/updater.sh <子指令>
#   install          產生 UPDATER_TOKEN 寫進 .env，裝 launchd（macOS）或 systemd（Linux）的服務，印出下一步
#   run              常駐：每 10 秒送心跳，收到升級要求就做一次升級，然後結束程序（讓服務管理員換成新版的腳本重啟）
#   once             送一次心跳、印出 api 的回應，不做任何事（除錯用）
#   status           設定、服務、安裝的版本與上一次的執行（--problems：只印有問題的）
#   upgrade <版本>   不經網頁，在主機上直接升級到那一版（流程與網頁按下去的一樣，但有人在場，不受冷卻與次數限制）
#   acknowledge      上一次是 failed（要人處理）：人處理完之後用它清掉，網頁的要求才會再被接受
#   prefetch         把目前標籤那一版的映像檔拉下來、標成 compose 用的名字（第一次安裝或小主機不用自己建置）
#   uninstall        停掉並移除服務（不動 .env 裡的權杖）
# 要相容 macOS 內建的 bash 3.2（launchd 跑的是 /bin/bash）：不用關聯陣列、${var,,}、mapfile、declare -n。
# 不 set -e：升級的每一步失敗都要走到對應的錯誤代碼與退回，由各步驟自己判斷。
# 變數分散在 updater/ 底下的幾個檔案裡賦值與使用，shellcheck 看單一檔案會誤報（SC2034、SC2154）。
# shellcheck disable=SC2034,SC2154
set -uo pipefail
# 正規式與排序不受語系影響（中文訊息照常輸出：這只改字元的分類，printf 照樣原樣輸出位元組）。
# 原本的語系記下來：呼叫 deploy-local.sh 時還給它，它的輸出格式不該因為我們而變。
if [[ -n "${LC_ALL+set}" ]]; then ORIG_LC_ALL="$LC_ALL"; ORIG_LC_ALL_SET=1; else ORIG_LC_ALL=""; ORIG_LC_ALL_SET=0; fi
export LC_ALL=C
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

# 子檔案在這裡一次載完，之後任何地方都不再 source：升級會 git checkout 換掉 scripts/ops/ 底下所有的檔案，
# 這支腳本在升級中途還要接著跑（退回、回報）。bash 是邊讀邊執行，晚載入的檔案會是新版的，和已經載入的舊版函式混在一起。
for _updater_module in config state heartbeat manifest upgrade service; do
  # shellcheck source=/dev/null
  . "$(dirname "${BASH_SOURCE[0]}")/updater/${_updater_module}.sh"
done
unset _updater_module

usage() {
  sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# ---------------------------------------------------------------- 子指令：run、once、upgrade、prefetch

cmd_run() {
  local rc count=0
  CONFIG_ERROR_PAUSE=1
  load_config
  require_token
  init_state_dir
  trap cleanup EXIT
  trap 'exit 143' TERM INT
  rotate_log
  recover_interrupted
  log "更新程式啟動（專案 ${PROJECT}，${API_URL}）"
  while true; do
    compute_install_for_heartbeat
    if send_heartbeat && [[ "$HB_ACTION" == upgrade ]]; then
      if request_seen "$HB_REQUEST"; then
        log "要求 ${HB_REQUEST} 已經處理過，略過（不執行、不回報）"
      else
        do_upgrade "$HB_VERSION" "$HB_REQUEST" web
        rc=$?
        # 做過一次就結束程序，讓 launchd／systemd 重啟成新版的腳本；鎖被拿走或被擋在門外（沒有開始）時繼續輪詢。
        ((rc == 2 || rc == 3)) || return 0
      fi
    fi
    count=$((count + 1))
    if ((RUN_ITERATIONS > 0 && count >= RUN_ITERATIONS)); then
      return 0
    fi
    sleep "$IDLE_SECONDS" &
    wait $!
  done
}

cmd_once() {
  load_config
  require_token
  init_state_dir
  trap cleanup EXIT
  UPDATER_ECHO=1
  compute_install_for_heartbeat
  if ! send_heartbeat; then
    info "心跳失敗（HTTP ${HB_HTTP:-無回應}）：api 沒有在跑、權杖不對，或 api 沒有設定 UPDATER_TOKEN（改了 .env 要 bash scripts/ops/deploy-local.sh --no-build）。"
    return 1
  fi
  info "serverVersion=${HB_SERVER_VERSION}"
  info "action=${HB_ACTION}"
  [[ -z "$HB_REQUEST" ]] || info "request=${HB_REQUEST}"
  [[ -z "$HB_VERSION" ]] || info "version=${HB_VERSION}"
  info "installState=${INSTALL_STATE} installedVersion=${INSTALLED_VERSION:-（無）}"
}

cmd_upgrade() {
  local ver="${1:-}"
  valid_version "$ver" || die "用法：bash scripts/ops/updater.sh upgrade <版本>（例如 0.2.0，不加 v）。"
  load_config
  require_token
  init_state_dir
  trap cleanup EXIT
  trap 'exit 143' TERM INT
  UPDATER_ECHO=1
  recover_interrupted
  do_upgrade "$ver" "$(new_guid)" manual
  if (($? == 2)); then
    info "另一個升級或部署正在跑（鎖 ${LOCK_DIR}），這次什麼都沒做。"
    return 1
  fi
  case "$RUN_STATE" in
    succeeded) info "升級完成：v${RUN_FROM} → v${RUN_TO}。" ;;
    rolled_back)
      info "新版沒有成功（${RUN_ERROR}），已經退回 v${RUN_FROM}。升級前的備份：${RUN_BACKUP:-（沒有）}；細節在 ${LOG_FILE}。"
      return 1
      ;;
    failed)
      info "升級失敗（${RUN_ERROR}），要人處理：看 ${LOG_FILE}，升級前的備份是 ${RUN_BACKUP:-（沒有）}（docs/OPERATIONS.md 第 21 節）。"
      return 1
      ;;
    *)
      info "升級被拒絕（${RUN_ERROR}），什麼都沒有改。細節在 ${LOG_FILE}。"
      return 1
      ;;
  esac
}

# 上一次是 failed（rollback_failed、interrupted：狀態不明，要人處理）時，網頁來的要求一律被拒絕（needs_attention）。
# 人處理完之後用這個清掉，印出原本的內容讓人最後確認一次。歷史記錄（history）照舊留著。
cmd_acknowledge() {
  load_config
  init_state_dir
  trap cleanup EXIT
  load_state
  if [[ "$RUN_STATE" != failed ]]; then
    info "沒有需要確認的失敗（上一次的執行是 ${RUN_STATE:-（沒有）}）。"
    return 0
  fi
  ops_lock_acquire || die "另一個升級或部署正在跑（鎖 ${LOCK_DIR}），現在不能確認。"
  info "清掉上一次的失敗：v${RUN_FROM} → v${RUN_TO}，${RUN_STATE}（${RUN_ERROR}），開始於 $(fmt_epoch "$RUN_STARTED")，備份 ${RUN_BACKUP:-（沒有）}。"
  rm -f "$STATE_FILE"
  log "人工確認：清掉 failed 的狀態（${RUN_ERROR}，v${RUN_FROM} → v${RUN_TO}）"
  info "之後網頁來的升級要求照常接受。"
}

cmd_prefetch() {
  local name ref head
  load_config
  init_state_dir
  trap cleanup EXIT
  UPDATER_ECHO=1
  require_docker
  compute_install
  [[ -n "$INSTALLED_VERSION" ]] || die "安裝目錄不在發行版的標籤上（${INSTALL_STATE}），沒有哪一版可以拉。"
  ops_lock_acquire || die "另一個升級或部署正在跑（鎖 ${LOCK_DIR}）。"
  fetch_manifest "$INSTALLED_VERSION" || die "說明檔有問題（${MANIFEST_ERROR}）：${BASE_URL}/v${INSTALLED_VERSION}/kumi-release.txt"
  head="$(git -C "$ROOT" rev-parse HEAD)"
  [[ "$M_version" == "$INSTALLED_VERSION" && "$M_commit" == "$head" ]] || die "說明檔的版本或提交和目前的工作目錄不同，不拉。"
  while read -r name ref; do
    info "拉 $ref"
    docker pull "$ref" </dev/null || die "拉不下來：$ref"
    check_image_revision "$ref" || die "映像檔 ${ref} 的 revision 標籤和說明檔的提交不同，不用它。"
    docker tag "$ref" "$name" || die "標不起來：$name"
  done <<EOF
$(image_targets)
EOF
  info "完成。接著執行：bash scripts/ops/deploy-local.sh --no-build"
}

# ---------------------------------------------------------------- 子指令：install、uninstall、status
cmd_install() {
  require_env_file
  load_config
  check_install_paths
  init_state_dir
  trap cleanup EXIT
  hand_state_dir_to_owner
  compute_install
  case "$INSTALL_STATE" in
    ready) ;;
    *) info "提醒：安裝目錄現在的狀態是 ${INSTALL_STATE}（要停在發行版的標籤、追蹤的檔案沒有修改，才升級得了）。服務還是會裝，但網頁上會顯示不能升級。" ;;
  esac
  ensure_token
  case "$(os_name)" in
    Darwin) install_launchd ;;
    Linux) install_systemd ;;
    *) die "不支援的系統（$(os_name)）：只有 macOS 與 Linux。" ;;
  esac
  cat <<EOF

下一步：
1. 讓 api 拿到權杖：bash scripts/ops/deploy-local.sh --no-build
2. 看狀態：bash scripts/ops/updater.sh status（約 10 秒後網頁的「設定 → 版本與升級」會顯示更新程式在線）
說明：docs/OPERATIONS.md 第 21 節。
EOF
}

cmd_uninstall() {
  local plist unit
  case "$(os_name)" in
    Darwin)
      plist="$(plist_path)"
      launchctl bootout "gui/$(id -u)/${LABEL}" >/dev/null 2>&1 || true
      rm -f "$plist"
      info "已移除服務 ${LABEL}。"
      ;;
    Linux)
      unit="$(unit_dir)/${UNIT}"
      if [[ "$(id -u)" != 0 ]]; then
        printf '用 root 做這三步移除：\n  sudo systemctl disable --now %s\n  sudo rm "%s"\n  sudo systemctl daemon-reload\n' "$UNIT" "$unit"
      else
        systemctl disable --now "$UNIT" >/dev/null 2>&1 || true
        rm -f "$unit"
        systemctl daemon-reload || true
        info "已移除服務 ${UNIT}。"
      fi
      ;;
    *) die "不支援的系統（$(os_name)）。" ;;
  esac
  info "${ENV_FILE} 裡的 UPDATER_TOKEN 沒有動；不要了就自己刪掉那一行，再 bash scripts/ops/deploy-local.sh --no-build。"
}

cmd_status() {
  local mode="${1:-}" service configured=no token
  load_config
  token="$TOKEN"
  [[ -z "$token" ]] || configured=yes
  service="$(service_state)"
  compute_install
  load_state
  if [[ "$mode" == --problems ]]; then
    if [[ "$configured" == yes && "$service" != running ]]; then
      printf '更新程式的服務沒有在跑（%s）：bash scripts/ops/updater.sh install\n' "$service"
    fi
    if [[ "$RUN_STATE" == failed ]]; then
      printf '上一次升級失敗（%s）：看 %s，升級前的備份是 %s（docs/OPERATIONS.md 第 21 節）。處理完之後執行 bash scripts/ops/updater.sh acknowledge，網頁的升級要求才會再被接受。\n' "${RUN_ERROR:-未知}" "$LOG_FILE" "${RUN_BACKUP:-（沒有）}"
    fi
    return 0
  fi
  if [[ "$configured" == yes ]]; then
    printf '設定：已設定權杖（UPDATER_TOKEN），api 網址 %s\n' "$API_URL"
  else
    printf '設定：還沒設定（.env 沒有 UPDATER_TOKEN，bash scripts/ops/updater.sh install）\n'
  fi
  printf '服務：%s（%s）\n' "$service" "$([[ "$(os_name)" == Darwin ]] && echo "$LABEL" || echo "$UNIT")"
  printf '安裝目錄：%s\n' "$INSTALL_STATE"
  printf '安裝的版本：%s\n' "${INSTALLED_VERSION:-（不在發行版的標籤上）}"
  if [[ -n "$RUN_ID" ]]; then
    printf '上一次執行：v%s → v%s，%s%s%s，%s%s\n' "$RUN_FROM" "$RUN_TO" "$RUN_STATE" \
      "${RUN_ERROR:+（${RUN_ERROR}）}" "${RUN_STEP:+，步驟 ${RUN_STEP}}" "$(fmt_epoch "$RUN_STARTED")" "${RUN_BACKUP:+，備份 ${RUN_BACKUP}}"
  else
    printf '上一次執行：（沒有）\n'
  fi
  if [[ -d "$LOCK_DIR" ]] && ops_lock_holder_alive; then
    printf '鎖：有人拿著（升級或部署正在跑）\n'
  fi
  if [[ -s "$HISTORY_FILE" ]]; then
    printf '最近的執行（新的在前，最多 %s 筆）：\n' "$HISTORY_SHOW"
    history_recent
  fi
}

main() {
  local cmd="${1:-}"
  [[ $# -eq 0 ]] || shift
  case "$cmd" in
    install) cmd_install ;;
    run) cmd_run ;;
    once) cmd_once ;;
    status) cmd_status "${1:-}" ;;
    upgrade) cmd_upgrade "${1:-}" ;;
    prefetch) cmd_prefetch ;;
    acknowledge) cmd_acknowledge ;;
    uninstall) cmd_uninstall ;;
    -h | --help | "") usage ;;
    *) usage >&2; die "不認得的子指令「${cmd}」。" ;;
  esac
}

# 和 main 寫在同一行：git checkout 換掉這個檔案時，bash 不會接著讀到換了一半的內容。
main "$@"; exit $?
