#!/bin/bash
# shellcheck shell=bash disable=SC2034,SC2154
# 更新程式的記錄、狀態檔、鎖與安裝目錄的狀態。
# 由 updater.sh 在一開始就全部載入（不單獨執行）。見 updater.sh 開頭的說明：升級時 git checkout 會換掉這些檔案，
# 所以載入一定要在任何升級動作之前做完，不然會讀到新舊混合的內容。

log() {
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$LOG_FILE" 2>/dev/null || true
  [[ "${UPDATER_ECHO:-}" != 1 ]] || printf '%s\n' "$*"
}

# 狀態資料夾要建得起來、寫得進去：用 root 跑過 install 之後它曾經變成 root 的，服務的帳號寫不進去，
# 而記錄、狀態、鎖的寫入錯誤都會被吞掉，看起來像是「什麼事都沒發生」。所以一開始就檢查，不行就是設定錯誤。
init_state_dir() {
  local probe="$STATE_DIR/.write-test.$$"
  if ! mkdir -p "$STATE_DIR" 2>/dev/null || ! : >"$probe" 2>/dev/null; then
    config_die "狀態資料夾 ${STATE_DIR} 建不了或寫不進去（常見原因：用 root 執行過 install，資料夾變成 root 的）。把它的擁有者換成跑更新程式的帳號：sudo chown -R <帳號> \"${STATE_DIR}\"。"
  fi
  rm -f "$probe"
  chmod 700 "$STATE_DIR" 2>/dev/null || true
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kumi-updater.XXXXXX")" || die "建不了暫存資料夾。"
}

# 記錄超過 1 MiB 就換檔。launchd.log 是 launchd 開著寫的：換檔之後新啟動的程序寫進新的檔案，
# 正在跑的這一個照舊寫進換過名字的舊檔，到下一次（升級或重啟）就換過來了。
rotate_one_log() {
  if [[ -f "$1" ]] && (($(file_bytes "$1") > LOG_MAX_BYTES)); then
    mv -f "$1" "$1.1" 2>/dev/null || true
  fi
}

rotate_log() {
  rotate_one_log "$LOG_FILE"
  rotate_one_log "$LAUNCHD_LOG_FILE"
}

cleanup() {
  stop_heartbeat_loop
  ops_lock_release
  [[ -z "$TMP_DIR" ]] || rm -rf "$TMP_DIR" 2>/dev/null || true
}

# ---------------------------------------------------------------- 狀態檔

save_state() {
  local tmp="$STATE_FILE.tmp.$$"
  {
    printf 'runId=%s\n' "$RUN_ID"
    printf 'runFrom=%s\n' "$RUN_FROM"
    printf 'runTo=%s\n' "$RUN_TO"
    printf 'runState=%s\n' "$RUN_STATE"
    printf 'runStep=%s\n' "$RUN_STEP"
    printf 'runError=%s\n' "$RUN_ERROR"
    printf 'runStartedAt=%s\n' "$RUN_STARTED"
    printf 'runFinishedAt=%s\n' "$RUN_FINISHED"
    printf 'runBackup=%s\n' "$RUN_BACKUP"
    printf 'runSource=%s\n' "$RUN_SOURCE"
  } >"$tmp" && mv -f "$tmp" "$STATE_FILE"
}

clear_run() {
  RUN_ID="" RUN_FROM="" RUN_TO="" RUN_STATE="" RUN_STEP="" RUN_ERROR="" RUN_STARTED="" RUN_FINISHED="" RUN_BACKUP=""
  RUN_SOURCE=manual
}

load_state() {
  local line key value
  clear_run
  [[ -f "$STATE_FILE" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^([A-Za-z]+)=(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    case "$key" in
      runId) [[ "$value" =~ $RE_GUID ]] && RUN_ID="$value" ;;
      runFrom) valid_version "$value" && RUN_FROM="$value" ;;
      runTo) valid_version "$value" && RUN_TO="$value" ;;
      runState)
        case "$value" in running | succeeded | failed | rolled_back | rejected) RUN_STATE="$value" ;; esac
        ;;
      runStep)
        case "$value" in preflight | backup | fetch | pull | switch | deploy | verify | rollback) RUN_STEP="$value" ;; esac
        ;;
      runError) [[ "$value" =~ $RE_ERROR ]] && RUN_ERROR="$value" ;;
      runStartedAt) [[ "$value" =~ $RE_EPOCH ]] && RUN_STARTED="$value" ;;
      runFinishedAt) [[ "$value" =~ $RE_EPOCH ]] && RUN_FINISHED="$value" ;;
      runBackup) [[ "$value" =~ $RE_BACKUP ]] && RUN_BACKUP="$value" ;;
      runSource)
        case "$value" in web | manual) RUN_SOURCE="$value" ;; esac
        ;;
    esac
  done <"$STATE_FILE"
  if [[ -z "$RUN_ID" || -z "$RUN_FROM" || -z "$RUN_TO" || -z "$RUN_STATE" || -z "$RUN_STARTED" ]]; then
    clear_run
  fi
}

set_step() {
  RUN_STEP="$1"
  save_state
  log "步驟：$1"
}

# 結束這一次執行（失敗或拒絕）：回傳 1，讓呼叫的步驟用 || return 往上傳。
end_run() {
  RUN_STATE="$1"
  RUN_ERROR="$2"
  log "結果：$1（$2）"
  return 1
}

# ---------------------------------------------------------------- 歷史與處理過的要求

# 一次執行結束就附加一行（狀態檔只留最近一次，被後來的執行蓋掉之後還查得到）：
# 時間|執行編號|從|到|結果|錯誤|備份檔|來源（web 或 manual）。欄位的值都經過格式檢查，不含 |。
append_history() {
  local tmp="$HISTORY_FILE.tmp.$$"
  printf '%s|%s|%s|%s|%s|%s|%s|%s\n' "$(now_epoch)" "$RUN_ID" "$RUN_FROM" "$RUN_TO" "$RUN_STATE" "$RUN_ERROR" "$RUN_BACKUP" "$RUN_SOURCE" \
    >>"$HISTORY_FILE" 2>/dev/null || return 0
  if tail -n "$HISTORY_KEEP" "$HISTORY_FILE" >"$tmp" 2>/dev/null; then mv -f "$tmp" "$HISTORY_FILE"; else rm -f "$tmp"; fi
}

# 網頁來的、有真的執行的（rejected 不算）次數，從 <epoch> 起算。
history_web_attempts_since() {
  [[ -f "$HISTORY_FILE" ]] || { echo 0; return; }
  awk -F'|' -v since="$1" '$8 == "web" && $5 != "rejected" && $1 + 0 >= since { n++ } END { print n + 0 }' "$HISTORY_FILE" 2>/dev/null || echo 0
}

# 這個版本從 <epoch> 起有沒有 rolled_back 或 failed 過。
history_version_failed_since() {
  [[ -f "$HISTORY_FILE" ]] || return 1
  awk -F'|' -v version="$1" -v since="$2" \
    '$4 == version && ($5 == "rolled_back" || $5 == "failed") && $1 + 0 >= since { found = 1 } END { exit !found }' "$HISTORY_FILE" 2>/dev/null
}

# 最近幾筆，新的在前，每筆一行人看的文字。
history_recent() {
  local t id from to st err bk src
  [[ -f "$HISTORY_FILE" ]] || return 0
  tail -n "$HISTORY_SHOW" "$HISTORY_FILE" 2>/dev/null | sed '1!G;h;$!d' | while IFS='|' read -r t id from to st err bk src; do
    [[ "$t" =~ $RE_EPOCH && "$from" =~ $RE_VERSION && "$to" =~ $RE_VERSION ]] || continue
    printf '  %s  v%s → v%s  %s%s%s（%s）\n' "$(fmt_epoch "$t")" "$from" "$to" "$st" "${err:+（${err}）}" "${bk:+，備份 ${bk}}" "$src"
  done
}

# 網頁的要求編號：處理過的就記下來，同一個編號再出現（api 重送、被重放）就略過。
request_seen() {
  [[ -f "$SEEN_FILE" ]] && grep -qxF -- "$1" "$SEEN_FILE" 2>/dev/null
}

remember_request() {
  local tmp="$SEEN_FILE.tmp.$$"
  printf '%s\n' "$1" >>"$SEEN_FILE" 2>/dev/null || return 0
  if tail -n "$SEEN_KEEP" "$SEEN_FILE" >"$tmp" 2>/dev/null; then mv -f "$tmp" "$SEEN_FILE"; else rm -f "$tmp"; fi
}

# ---------------------------------------------------------------- 安裝目錄的狀態

compute_install() {
  local top tags tag count=0 found="" porcelain
  INSTALL_STATE=unknown
  INSTALLED_VERSION=""
  command -v git >/dev/null 2>&1 || return 0
  if ! top="$(git --no-optional-locks -C "$ROOT" rev-parse --show-toplevel 2>/dev/null)"; then
    INSTALL_STATE=not_git
    return 0
  fi
  if [[ "$(cd "$top" && pwd -P)" != "$ROOT" ]]; then
    INSTALL_STATE=not_git
    return 0
  fi
  if ! tags="$(git --no-optional-locks -C "$ROOT" tag --points-at HEAD 2>/dev/null)"; then
    return 0
  fi
  while IFS= read -r tag; do
    if [[ "$tag" == v* ]] && valid_version "${tag#v}"; then
      count=$((count + 1))
      found="${tag#v}"
    fi
  done <<<"$tags"
  if ((count != 1)); then
    INSTALL_STATE=not_release
    return 0
  fi
  INSTALLED_VERSION="$found"
  if ! porcelain="$(git --no-optional-locks -C "$ROOT" status --porcelain --untracked-files=no 2>/dev/null)"; then
    return 0
  fi
  if [[ -n "$porcelain" ]]; then
    INSTALL_STATE=dirty
    return 0
  fi
  INSTALL_STATE=ready
}

# 升級進行中，工作目錄會暫時在新舊之間：心跳照升級開始時的樣子報，不重新量。
compute_install_for_heartbeat() {
  load_state
  if [[ "$RUN_STATE" == running ]]; then
    INSTALL_STATE=ready
    INSTALLED_VERSION="$RUN_FROM"
  else
    compute_install
  fi
}
