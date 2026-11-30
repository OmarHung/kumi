#!/bin/bash
# shellcheck shell=bash disable=SC2034,SC2154
# 升級的步驟、退回與一次完整的升級。
# 由 updater.sh 在一開始就全部載入（不單獨執行）。見 updater.sh 開頭的說明：升級時 git checkout 會換掉這些檔案，
# 所以載入一定要在任何升級動作之前做完，不然會讀到新舊混合的內容。

# ---------------------------------------------------------------- 升級的步驟

# 安裝目錄的狀態與原本的提交（ORIG_COMMIT）在 do_upgrade 拿到鎖之後量好：這裡只看結果。
step_preflight() {
  set_step preflight
  [[ "$INSTALL_STATE" == ready && -n "$ORIG_COMMIT" ]] || { end_run rejected install_not_ready; return 1; }
  fetch_manifest "$RUN_TO" || { end_run rejected "$MANIFEST_ERROR"; return 1; }
  [[ "$M_version" == "$RUN_TO" ]] || { end_run rejected version_mismatch; return 1; }
  [[ "$(ver_cmp "$RUN_TO" "$INSTALLED_VERSION")" == 1 ]] || { end_run rejected not_newer; return 1; }
  [[ "$(ver_cmp "$INSTALLED_VERSION" "$M_min_from")" != -1 ]] || { end_run rejected upgrade_path_unsupported; return 1; }
}

step_backup() {
  local path name
  set_step backup
  # lib.sh 的函式失敗時用 die（exit）：放進子 shell，退出不會帶走整個更新程式。
  if ! path="$( (require_setup && make_labeled_backup pre-upgrade && printf '%s' "$BACKUP_PATH") 2>>"$LOG_FILE" )"; then
    end_run rejected backup_failed
    return 1
  fi
  # lib.sh 的函式可能另外印說明到標準輸出：只取最後一行（備份的路徑）。
  path="${path##*$'\n'}"
  name="${path##*/}"
  [[ "$name" =~ $RE_BACKUP ]] || { end_run rejected backup_failed; return 1; }
  RUN_BACKUP="$name"
  save_state
  log "已備份：$name"
}

step_fetch() {
  local local_commit tag="refs/tags/v${RUN_TO}"
  set_step fetch
  if local_commit="$(git -C "$ROOT" rev-parse -q --verify "${tag}^{commit}" 2>/dev/null)"; then
    [[ "$local_commit" == "$M_commit" ]] || { end_run rejected commit_mismatch; return 1; }
    return 0
  fi
  # 不問帳密（沒有人在回答，會一直卡住），而且太慢就放棄（低於 1000 B/s 超過 60 秒）。
  if ! GIT_TERMINAL_PROMPT=0 git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=60 -C "$ROOT" \
    fetch --no-tags "$REMOTE" "${tag}:${tag}" >>"$LOG_FILE" 2>&1 </dev/null; then
    end_run rejected fetch_failed
    return 1
  fi
  local_commit="$(git -C "$ROOT" rev-parse -q --verify "${tag}^{commit}" 2>/dev/null || true)"
  if [[ "$local_commit" != "$M_commit" ]]; then
    git -C "$ROOT" tag -d "v${RUN_TO}" >/dev/null 2>&1 || true
    end_run rejected commit_mismatch
    return 1
  fi
}

# 把目前 compose 用的映像檔另外標成 :kumi-rollback，再用 digest 拉新的。
step_pull() {
  local name ref
  set_step pull
  ROLLBACK_TAGGED=""
  while read -r name ref; do
    if docker image inspect "$name" >/dev/null 2>&1 </dev/null; then
      if docker tag "$name" "${name}:kumi-rollback" >>"$LOG_FILE" 2>&1 </dev/null; then
        ROLLBACK_TAGGED="${ROLLBACK_TAGGED}${name}"$'\n'
      else
        end_run rejected pull_failed
        return 1
      fi
    fi
  done <<EOF
$(image_targets)
EOF
  while read -r name ref; do
    log "拉映像檔：$ref"
    if ! docker pull "$ref" >>"$LOG_FILE" 2>&1 </dev/null; then
      end_run rejected pull_failed
      return 1
    fi
    if ! check_image_revision "$ref"; then
      log "映像檔 ${ref} 的 revision 標籤和說明檔的提交 ${M_commit} 不同"
      end_run rejected image_mismatch
      return 1
    fi
  done <<EOF
$(image_targets)
EOF
}

# 把工作目錄與映像檔換回升級之前的樣子（程式與映像檔，不碰資料）。
# 退回的是升級開始時記下的提交，不是標籤名：標籤可能在升級的過程中被刪掉或移走。
restore_previous() {
  local name rc=0
  git -C "$ROOT" checkout -q --detach "$ORIG_COMMIT" >>"$LOG_FILE" 2>&1 </dev/null || rc=1
  while read -r name; do
    [[ -n "$name" ]] || continue
    docker tag "${name}:kumi-rollback" "$name" >>"$LOG_FILE" 2>&1 </dev/null || rc=1
  done <<EOF
$ROLLBACK_TAGGED
EOF
  return "$rc"
}

step_switch() {
  local name ref
  set_step switch
  if ! git -C "$ROOT" checkout -q --detach "refs/tags/v${RUN_TO}" >>"$LOG_FILE" 2>&1 </dev/null; then
    git -C "$ROOT" checkout -q --detach "$ORIG_COMMIT" >>"$LOG_FILE" 2>&1 </dev/null || true
    end_run rejected switch_failed
    return 1
  fi
  while read -r name ref; do
    if ! docker tag "$ref" "$name" >>"$LOG_FILE" 2>&1 </dev/null; then
      restore_previous || true
      end_run rejected switch_failed
      return 1
    fi
  done <<EOF
$(image_targets)
EOF
}

# 一定用新版的 deploy-local.sh：切換之後 $ROOT 裡的就是新版。
# 把自己持有的鎖交給它（它驗證真的是我們拿著，就不重複拿）；語系還給原本的（自己用 LC_ALL=C 只是為了正規式與排序穩定）。
run_deploy() {
  local -a locale_env
  if ((ORIG_LC_ALL_SET == 1)); then locale_env=(env "LC_ALL=${ORIG_LC_ALL}"); else locale_env=(env -u LC_ALL); fi
  "${locale_env[@]}" "${OPS_LOCK_ENV}=$$" bash "$ROOT/scripts/ops/deploy-local.sh" --no-build >>"$LOG_FILE" 2>&1 </dev/null
}

step_deploy() {
  set_step deploy
  run_deploy
}

# 心跳回應裡的 serverVersion 要等於目標版本，最多等 VERIFY_SECONDS 秒。
step_verify() {
  local deadline
  set_step verify
  INSTALL_STATE=ready
  INSTALLED_VERSION="$RUN_FROM"
  deadline=$((SECONDS + VERIFY_SECONDS))
  while true; do
    if send_heartbeat && [[ "$HB_SERVER_VERSION" == "$RUN_TO" ]]; then
      return 0
    fi
    ((SECONDS < deadline)) || return 1
    sleep "$VERIFY_INTERVAL"
  done
}

# 新版部署失敗或版本不對：退回程式與映像檔，再部署一次。資料絕不自動還原。
rollback_after() {
  local code="$1"
  set_step rollback
  log "新版失敗（${code}），退回 v${RUN_FROM}"
  if restore_previous && run_deploy; then
    RUN_STATE=rolled_back
    RUN_ERROR="$code"
  else
    RUN_STATE=failed
    RUN_ERROR=rollback_failed
  fi
  log "結果：${RUN_STATE}（${RUN_ERROR}）"
}

upgrade_flow() {
  step_preflight || return 0
  step_backup || return 0
  step_fetch || return 0
  step_pull || return 0
  step_switch || return 0
  if ! step_deploy; then
    rollback_after deploy_failed
    return 0
  fi
  if ! step_verify; then
    rollback_after verify_failed
    return 0
  fi
  RUN_STATE=succeeded
  RUN_ERROR=""
  log "結果：succeeded（v${RUN_FROM} → v${RUN_TO}）"
}

# 網頁的要求被拒絕在「還沒開始」的階段（鎖被拿走、failed 還沒確認、冷卻、次數太多）：
# 不動狀態檔（那是上一次或另一個執行的），只用心跳報一次 rejected。報成功了才算處理過（api 沒收到就會再送一次）。
report_request_rejected() {
  local run_id="$1" ver="$2" code="$3" ts
  [[ -n "$INSTALLED_VERSION" ]] || compute_install_for_heartbeat
  ts="$(now_epoch)"
  RUN_ID="$run_id" RUN_FROM="${INSTALLED_VERSION:-$UNKNOWN_VERSION}" RUN_TO="$ver" RUN_STATE=rejected RUN_STEP="" RUN_ERROR="$code"
  RUN_STARTED="$ts" RUN_FINISHED="$ts" RUN_BACKUP=""
  if send_heartbeat; then
    [[ "$RUN_SOURCE" != web ]] || remember_request "$run_id"
  fi
  log "這次要求（v${ver}）被拒絕：${code}"
}

# 網頁來的要求才擋（在主機上手動 upgrade 是有人在場，不受限）。印出拒絕的代碼，沒事就什麼都不印。
# 順序：上一次 failed 沒人確認 → 同一版剛失敗過 → 24 小時內網頁來的執行太多次。
web_gate_code() {
  local ver="$1" now
  now="$(now_epoch)"
  load_state
  if [[ "$RUN_STATE" == failed ]]; then echo needs_attention; return; fi
  if history_version_failed_since "$ver" $((now - COOLDOWN_SECONDS)); then echo cooldown; return; fi
  if (($(history_web_attempts_since $((now - ATTEMPT_WINDOW_SECONDS))) >= MAX_WEB_ATTEMPTS)); then echo too_many_attempts; fi
}

# 做一次升級（網頁的要求或主機上直接下的指令）：do_upgrade <版本> <執行編號> <web|manual>。
# 回傳 0 表示執行過（成敗看 RUN_STATE）、2 表示鎖被拿走、3 表示網頁的要求被擋在門外。
# 先拿鎖才量安裝目錄：沒拿到鎖就不碰 git（另一個執行可能正在切換工作目錄）。
do_upgrade() {
  local ver="$1" run_id="$2" source="$3" ts gate=""
  RUN_SOURCE="$source"
  if ! ops_lock_acquire; then
    report_request_rejected "$run_id" "$ver" busy
    return 2
  fi
  rotate_log
  if [[ "$source" == web ]]; then
    gate="$(web_gate_code "$ver")"
    if [[ -n "$gate" ]]; then
      ops_lock_release
      report_request_rejected "$run_id" "$ver" "$gate"
      return 3
    fi
    remember_request "$run_id"
  fi
  compute_install
  ORIG_COMMIT="$(git --no-optional-locks -C "$ROOT" rev-parse HEAD 2>/dev/null || true)"
  ts="$(now_epoch)"
  RUN_ID="$run_id" RUN_FROM="${INSTALLED_VERSION:-$UNKNOWN_VERSION}" RUN_TO="$ver" RUN_STATE=running RUN_STEP=preflight RUN_ERROR=""
  RUN_STARTED="$ts" RUN_FINISHED="" RUN_BACKUP=""
  save_state
  log "開始升級 v${RUN_FROM} → v${RUN_TO}（執行 ${RUN_ID}，${RUN_SOURCE}）"
  start_heartbeat_loop
  upgrade_flow
  stop_heartbeat_loop
  RUN_FINISHED="$(now_epoch)"
  save_state
  append_history
  compute_install
  send_heartbeat || true
  ops_lock_release
  return 0
}

# 啟動時上一次還是 running，又沒有別的程序拿著鎖：更新程式在中途被停掉，狀態不明，改成 failed／interrupted，不自動退回。
# 「拿著鎖」要連程序的啟動時間都對才算（重開機之後 pid 可能被別的程序用掉）。
recover_interrupted() {
  load_state
  [[ "$RUN_STATE" == running ]] || return 0
  if [[ -d "$LOCK_DIR" ]] && ops_lock_holder_alive; then
    return 0
  fi
  rm -rf "$LOCK_DIR"
  RUN_STATE=failed
  RUN_ERROR=interrupted
  RUN_FINISHED="$(now_epoch)"
  save_state
  append_history
  log "上一次的升級（v${RUN_FROM} → v${RUN_TO}）執行到一半被停掉，標成 failed／interrupted：要人檢查（docs/OPERATIONS.md 第 21 節）"
}
