#!/bin/bash
# shellcheck shell=bash disable=SC2034,SC2154
# 服務（launchd／systemd）的安裝、移除與狀態。
# 由 updater.sh 在一開始就全部載入（不單獨執行）。見 updater.sh 開頭的說明：升級時 git checkout 會換掉這些檔案，
# 所以載入一定要在任何升級動作之前做完，不然會讀到新舊混合的內容。

random_token() {
  local body=""
  body="$(LC_ALL=C tr -dc 'A-Za-z0-9_-' </dev/urandom 2>/dev/null | head -c 43)" || true
  [[ "${#body}" -eq 43 ]] || die "產生不出權杖。"
  printf 'kup_%s' "$body"
}

# 把 UPDATER_TOKEN 寫進 .env：已經有就不動；沒有就加；有一行空的就填。檔案的權限與擁有者不變（用 >> 與 cat > 寫，不換檔案）。
ensure_token() {
  local current token tmp
  current="$(env_get UPDATER_TOKEN)"
  if [[ -n "$current" ]]; then
    [[ "$current" =~ $RE_TOKEN ]] || die "UPDATER_TOKEN 的格式不對：刪掉那一行再執行一次。"
    info "UPDATER_TOKEN 已經設好（${ENV_FILE}）。"
    return 0
  fi
  token="$(random_token)"
  if grep -qE '^UPDATER_TOKEN=' "$ENV_FILE"; then
    tmp="$TMP_DIR/env.new"
    sed "s|^UPDATER_TOKEN=.*|UPDATER_TOKEN=${token}|" "$ENV_FILE" >"$tmp" || die "改不了 ${ENV_FILE}。"
    cat "$tmp" >"$ENV_FILE" || die "寫不進 ${ENV_FILE}。"
  else
    [[ -z "$(tail -c 1 "$ENV_FILE")" ]] || printf '\n' >>"$ENV_FILE"
    printf 'UPDATER_TOKEN=%s\n' "$token" >>"$ENV_FILE" || die "寫不進 ${ENV_FILE}。"
  fi
  info "已產生 UPDATER_TOKEN 寫進 ${ENV_FILE}（不會印出來）。"
}

render_template() {
  local template="$1" user="$2"
  [[ -r "$template" ]] || die "找不到範本 ${template}。"
  sed -e "s|@LABEL@|${LABEL}|g" -e "s|@UNIT@|${UNIT}|g" -e "s|@ROOT@|${ROOT}|g" \
    -e "s|@STATE_DIR@|${STATE_DIR}|g" -e "s|@ENV_FILE@|${ENV_FILE}|g" \
    -e "s|@PROJECT@|${PROJECT}|g" -e "s|@USER@|${user}|g" "$template"
}

check_install_paths() {
  [[ "$PROJECT" =~ $RE_PROJECT ]] || die "專案名稱（${PROJECT}）只能用小寫英文字母、數字、_ -，才放得進服務的名稱。"
  [[ "$ROOT" =~ $RE_PATH && "$ENV_FILE" =~ $RE_PATH ]] ||
    die "安裝目錄或 .env 的路徑有特殊字元（只能用英文字母、數字、空白與 . _ / + @ -），放不進服務的設定。"
}

os_name() { printf '%s' "${UPDATER_OS:-$(uname -s)}"; }

plist_path() { printf '%s/%s.plist' "${UPDATER_LAUNCH_AGENTS_DIR:-$HOME/Library/LaunchAgents}" "$LABEL"; }
unit_dir() { printf '%s' "${UPDATER_SYSTEMD_DIR:-/etc/systemd/system}"; }

install_launchd() {
  local plist uid
  plist="$(plist_path)"
  uid="$(id -u)"
  mkdir -p "$(dirname "$plist")" "$STATE_DIR"
  render_template "$TEMPLATE_DIR/kumi.updater.plist" "" >"$plist" || die "寫不出 ${plist}。"
  chmod 644 "$plist"
  launchctl bootout "gui/${uid}/${LABEL}" >/dev/null 2>&1 || true
  launchctl bootstrap "gui/${uid}" "$plist" || die "launchctl 載入失敗。手動試：launchctl bootstrap gui/${uid} ${plist}"
  info "已安裝並啟動服務 ${LABEL}（${plist}）。登入這個帳號之後它會自己跑；記錄在 ${STATE_DIR}/。"
}

install_systemd() {
  local owner generated dir
  owner="$(ls -ld "$ROOT" | awk '{ print $3 }')"
  [[ "$owner" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "讀不出安裝目錄的擁有者。"
  generated="$STATE_DIR/${UNIT}"
  mkdir -p "$STATE_DIR"
  render_template "$TEMPLATE_DIR/kumi-updater.service" "$owner" >"$generated" || die "寫不出 ${generated}。"
  dir="$(unit_dir)"
  if [[ "$(id -u)" != 0 ]]; then
    cat <<EOF
服務的設定檔已經產生在 ${generated}（以 ${owner} 的身分執行）。用 root 做這三步裝起來：
  sudo cp "${generated}" "${dir}/${UNIT}"
  sudo systemctl daemon-reload
  sudo systemctl enable --now ${UNIT}
EOF
    return 0
  fi
  cp "$generated" "${dir}/${UNIT}" || die "寫不進 ${dir}/${UNIT}。"
  systemctl daemon-reload && systemctl enable --now "$UNIT" || die "systemctl 啟動失敗：systemctl status ${UNIT}"
  info "已安裝並啟動服務 ${UNIT}。"
}

cmd_install() {
  require_env_file
  load_config
  check_install_paths
  init_state_dir
  trap cleanup EXIT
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

# running、stopped、missing 或 unknown。
service_state() {
  case "$(os_name)" in
    Darwin)
      if launchctl list "$LABEL" >/dev/null 2>&1; then echo running
      elif [[ -f "$(plist_path)" ]]; then echo stopped
      else echo missing; fi
      ;;
    Linux)
      command -v systemctl >/dev/null 2>&1 || { echo unknown; return; }
      if systemctl is-active --quiet "$UNIT" 2>/dev/null; then echo running
      elif [[ -f "$(unit_dir)/${UNIT}" ]]; then echo stopped
      else echo missing; fi
      ;;
    *) echo unknown ;;
  esac
}

# 用 root 跑 install 時，狀態資料夾（含服務的 unit）是 root 建的：服務的帳號（安裝目錄的擁有者）寫不進去，
# 記錄與狀態的寫入錯誤又都被吞掉。所以 root 安裝時把它交給服務的帳號。
hand_state_dir_to_owner() {
  local owner
  [[ "$(id -u)" == 0 ]] || return 0
  owner="$(ls -ld "$ROOT" | awk '{ print $3 }')"
  [[ "$owner" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "讀不出安裝目錄的擁有者。"
  chown -R "$owner" "$STATE_DIR" || die "chown 失敗：sudo chown -R ${owner} \"${STATE_DIR}\""
}
