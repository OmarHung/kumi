#!/bin/bash
# 主機上的更新程式（docs/OPERATIONS.md 第 21 節）：輪詢 api，看擁有者有沒有在網頁上按「升級」，有就在這台主機上升級。
# 不在容器裡、不碰 docker.sock：api 只傳達「要升到哪一版」，其他一切（說明檔、標籤的提交、映像檔的 digest）都由這支腳本自己向 GitHub 確認。
# 用法：bash scripts/ops/updater.sh <子指令>
#   install          產生 UPDATER_TOKEN 寫進 .env，裝 launchd（macOS）或 systemd（Linux）的服務，印出下一步
#   run              常駐：每 10 秒送心跳，收到升級要求就做一次升級，然後結束程序（讓服務管理員換成新版的腳本重啟）
#   once             送一次心跳、印出 api 的回應，不做任何事（除錯用）
#   status           設定、服務、安裝的版本與上一次的執行（--problems：只印有問題的）
#   upgrade <版本>   不經網頁，在主機上直接升級到那一版（流程與網頁按下去的一樣）
#   prefetch         把目前標籤那一版的映像檔拉下來、標成 compose 用的名字（第一次安裝或小主機不用自己建置）
#   uninstall        停掉並移除服務（不動 .env 裡的權杖）
# 要相容 macOS 內建的 bash 3.2（launchd 跑的是 /bin/bash）：不用關聯陣列、${var,,}、mapfile、declare -n。
# 不 set -e：升級的每一步失敗都要走到對應的錯誤代碼與退回，由各步驟自己判斷。
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

readonly LABEL="kumi.updater.${PROJECT}"
readonly UNIT="kumi-updater-${PROJECT}.service"
readonly STATE_DIR="$ROOT/data/updater"
readonly STATE_FILE="$STATE_DIR/state"
readonly LOG_FILE="$STATE_DIR/updater.log"
readonly LOCK_DIR="$STATE_DIR/lock"
readonly TEMPLATE_DIR="$ROOT/deploy/updater"
readonly DEFAULT_RELEASE_BASE_URL="https://github.com/OmarHung/kumi/releases/download"
readonly LOG_MAX_BYTES=1048576
readonly MANIFEST_MAX_BYTES=4096
readonly HEARTBEAT_MAX_BYTES=4096
readonly UNKNOWN_VERSION=0.0.0

# 每個值都用嚴格的正規式檢查：api 的回應、說明檔、狀態檔裡的東西都不信任，也絕不 eval 或 source。
readonly RE_VERSION='^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$'
readonly RE_GUID='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
readonly RE_COMMIT='^[0-9a-f]{40}$'
readonly RE_IMAGE='^[a-z0-9.-]+(:[0-9]+)?(/[a-z0-9._-]+)+@sha256:[0-9a-f]{64}$'
readonly RE_TOKEN='^kup_[A-Za-z0-9_-]{43}$'
readonly RE_ERROR='^[a-z_]{1,40}$'
readonly RE_BACKUP='^[A-Za-z0-9._-]{1,120}$'
readonly RE_EPOCH='^[0-9]{1,12}$'
readonly RE_REMOTE='^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$'
readonly RE_PROJECT='^[a-z0-9][a-z0-9_-]{0,60}$'
# 放進 plist 與 unit 的路徑：不收會被 XML、systemd 或 sed 當成特殊字元的（& < > " ' \ % |）。
readonly RE_PATH='^[A-Za-z0-9._/ +@-]+$'
readonly RE_HOST_URL='^(https?)://(([A-Za-z0-9.-]+)|(\[[0-9A-Fa-f:]+\]))(:[0-9]{1,5})?$'
readonly RE_BASE_URL='^https?://[A-Za-z0-9._~%/:-]+$'
readonly RE_DIGITS='^[0-9]{1,6}$'

# 設定（load_config 填）
TOKEN=""
API_URL=""
BASE_URL=""
REMOTE=origin
ALLOW_INSECURE=0
HEARTBEAT_SECONDS=5
IDLE_SECONDS=10
VERIFY_SECONDS=60
VERIFY_INTERVAL=2
RUN_ITERATIONS=0

# 狀態
RUN_ID="" RUN_FROM="" RUN_TO="" RUN_STATE="" RUN_STEP="" RUN_ERROR="" RUN_STARTED="" RUN_FINISHED="" RUN_BACKUP=""
INSTALL_STATE=unknown
INSTALLED_VERSION=""
HB_HTTP="" HB_ACTION=none HB_REQUEST="" HB_VERSION="" HB_SERVER_VERSION=""
M_format="" M_version="" M_commit="" M_min_from="" M_api="" M_backup="" M_ai_worker="" M_ai_egress=""
MANIFEST_ERROR=""
ROLLBACK_TAGGED=""
HB_PID=""
LOCK_HELD=0
TMP_DIR=""
ORIG_COMMIT=""

usage() {
  sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

# ---------------------------------------------------------------- 小工具

valid_version() { [[ "${1:-}" =~ $RE_VERSION ]]; }

# 比較兩個版本：印 -1、0、1（第一個比第二個舊、一樣、新）。
ver_cmp() {
  local a1 a2 a3 b1 b2 b3
  IFS=. read -r a1 a2 a3 <<<"$1"
  IFS=. read -r b1 b2 b3 <<<"$2"
  if ((a1 != b1)); then ((a1 < b1)) && echo -1 || echo 1; return; fi
  if ((a2 != b2)); then ((a2 < b2)) && echo -1 || echo 1; return; fi
  if ((a3 != b3)); then ((a3 < b3)) && echo -1 || echo 1; return; fi
  echo 0
}

now_epoch() { date +%s; }

fmt_epoch() {
  date -r "$1" '+%Y-%m-%d %H:%M:%S' 2>/dev/null || date -d "@$1" '+%Y-%m-%d %H:%M:%S' 2>/dev/null || printf '%s' "$1"
}

new_guid() {
  local g hex
  if command -v uuidgen >/dev/null 2>&1; then
    g="$(uuidgen | tr 'A-Z' 'a-z')"
  elif [[ -r /proc/sys/kernel/random/uuid ]]; then
    g="$(tr 'A-Z' 'a-z' </proc/sys/kernel/random/uuid)"
  else
    hex="$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')"
    g="${hex:0:8}-${hex:8:4}-${hex:12:4}-${hex:16:4}-${hex:20:12}"
  fi
  [[ "$g" =~ $RE_GUID ]] || die "產生不出執行編號。"
  printf '%s' "$g"
}

file_bytes() { wc -c <"$1" | tr -d ' '; }

log() {
  printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >>"$LOG_FILE" 2>/dev/null || true
  [[ "${UPDATER_ECHO:-}" != 1 ]] || printf '%s\n' "$*"
}

init_state_dir() {
  mkdir -p "$STATE_DIR" || die "建不了 ${STATE_DIR}。"
  chmod 700 "$STATE_DIR" 2>/dev/null || true
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/kumi-updater.XXXXXX")" || die "建不了暫存資料夾。"
}

rotate_log() {
  if [[ -f "$LOG_FILE" ]] && (($(file_bytes "$LOG_FILE") > LOG_MAX_BYTES)); then
    mv -f "$LOG_FILE" "$LOG_FILE.1" 2>/dev/null || true
  fi
}

cleanup() {
  stop_heartbeat_loop
  if ((LOCK_HELD == 1)); then
    rm -rf "$LOCK_DIR" 2>/dev/null || true
    LOCK_HELD=0
  fi
  [[ -z "$TMP_DIR" ]] || rm -rf "$TMP_DIR" 2>/dev/null || true
}

# ---------------------------------------------------------------- 設定

positive_or_default() {
  local value="$1" default="$2"
  if [[ "$value" =~ $RE_DIGITS ]]; then printf '%s' "$value"; else printf '%s' "$default"; fi
}

load_config() {
  local base host_url
  TOKEN="$(env_get UPDATER_TOKEN)"
  ALLOW_INSECURE=0
  [[ "$(env_get UPDATER_ALLOW_INSECURE)" != 1 ]] || ALLOW_INSECURE=1
  API_URL="$(env_get UPDATER_API_URL "http://127.0.0.1:$(env_get PMTOOL_PORT 8080)")"
  API_URL="${API_URL%/}"
  BASE_URL="$(env_get UPDATER_RELEASE_BASE_URL "$DEFAULT_RELEASE_BASE_URL")"
  BASE_URL="${BASE_URL%/}"
  REMOTE="$(env_get UPDATER_GIT_REMOTE origin)"
  HEARTBEAT_SECONDS="$(positive_or_default "${UPDATER_HEARTBEAT_SECONDS:-}" 5)"
  IDLE_SECONDS="$(positive_or_default "${UPDATER_IDLE_SECONDS:-}" 10)"
  VERIFY_SECONDS="$(positive_or_default "${UPDATER_VERIFY_SECONDS:-}" 60)"
  VERIFY_INTERVAL="$(positive_or_default "${UPDATER_VERIFY_INTERVAL:-}" 2)"
  RUN_ITERATIONS="$(positive_or_default "${UPDATER_RUN_ITERATIONS:-}" 0)"

  [[ -z "$TOKEN" || "$TOKEN" =~ $RE_TOKEN ]] || die "UPDATER_TOKEN 的格式不對（要是 kup_ 加 43 個字元）：刪掉那一行再執行 bash scripts/ops/updater.sh install。"
  [[ "$REMOTE" =~ $RE_REMOTE ]] || die "UPDATER_GIT_REMOTE 只能用英文字母、數字、. _ -。"
  [[ "$API_URL" =~ $RE_HOST_URL ]] || die "UPDATER_API_URL 不是 http(s)://主機[:連接埠] 的格式。"
  # 權杖會送到這個網址：http 只在本機（回送位址）或明講 UPDATER_ALLOW_INSECURE=1 時允許。
  host_url="${API_URL#*://}"
  if [[ "$API_URL" == http://* && "$ALLOW_INSECURE" != 1 ]]; then
    case "$host_url" in
      127.0.0.1 | 127.0.0.1:* | localhost | localhost:* | "[::1]" | "[::1]":*) ;;
      *) die "UPDATER_API_URL 用 http 連到本機以外的主機：權杖會明文送出。改用 https，或明確設定 UPDATER_ALLOW_INSECURE=1（只在演練用）。" ;;
    esac
  fi
  base="$BASE_URL"
  [[ "$base" =~ $RE_BASE_URL ]] || die "UPDATER_RELEASE_BASE_URL 的格式不對。"
  if [[ "$base" == http://* && "$ALLOW_INSECURE" != 1 ]]; then
    die "UPDATER_RELEASE_BASE_URL 要用 https（演練時設 UPDATER_ALLOW_INSECURE=1 才允許 http）。"
  fi
}

require_token() {
  [[ -n "$TOKEN" ]] || die "UPDATER_TOKEN 還沒設定（${ENV_FILE}）。先執行 bash scripts/ops/updater.sh install。"
}

# curl 的 --proto：https 的網址只收 https；http 的網址（已經在 load_config 確認允許）只收 http。
proto_for() {
  case "$1" in
    https://*) printf '=https' ;;
    *) printf '=http' ;;
  esac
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
  } >"$tmp" && mv -f "$tmp" "$STATE_FILE"
}

clear_run() {
  RUN_ID="" RUN_FROM="" RUN_TO="" RUN_STATE="" RUN_STEP="" RUN_ERROR="" RUN_STARTED="" RUN_FINISHED="" RUN_BACKUP=""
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

# ---------------------------------------------------------------- 鎖（macOS 沒有 flock：mkdir 加 pid）

lock_holder_alive() {
  local pid
  pid="$(cat "$LOCK_DIR/pid" 2>/dev/null || true)"
  if [[ "$pid" =~ ^[0-9]+$ ]]; then
    kill -0 "$pid" 2>/dev/null
    return $?
  fi
  # 還沒寫 pid：剛建立的鎖算有人拿著；超過一分鐘還沒有 pid 是上一次建到一半就中斷的。
  [[ -d "$LOCK_DIR" ]] && [[ -z "$(find "$LOCK_DIR" -maxdepth 0 -mmin +1 2>/dev/null)" ]]
}

acquire_lock() {
  if ! mkdir "$LOCK_DIR" 2>/dev/null; then
    if [[ -d "$LOCK_DIR" ]] && ! lock_holder_alive; then
      rm -rf "$LOCK_DIR"
      mkdir "$LOCK_DIR" 2>/dev/null || return 1
    else
      return 1
    fi
  fi
  printf '%s' "$$" >"$LOCK_DIR/pid"
  LOCK_HELD=1
}

# ---------------------------------------------------------------- 安裝目錄的狀態

compute_install() {
  local top tags tag count=0 found="" porcelain
  INSTALL_STATE=unknown
  INSTALLED_VERSION=""
  command -v git >/dev/null 2>&1 || return 0
  if ! top="$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null)"; then
    INSTALL_STATE=not_git
    return 0
  fi
  if [[ "$(cd "$top" && pwd -P)" != "$ROOT" ]]; then
    INSTALL_STATE=not_git
    return 0
  fi
  if ! tags="$(git -C "$ROOT" tag --points-at HEAD 2>/dev/null)"; then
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
  if ! porcelain="$(git -C "$ROOT" status --porcelain --untracked-files=no 2>/dev/null)"; then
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

# ---------------------------------------------------------------- 心跳

# 用目前的 RUN_*、INSTALL_STATE 送一次心跳，解析回應到 HB_*。回應的每個值都嚴格檢查，不合就整個當作無效。
send_heartbeat() {
  local body out code line key value seen=,
  local action="" request="" version="" server=""
  HB_HTTP="" HB_ACTION=none HB_REQUEST="" HB_VERSION="" HB_SERVER_VERSION=""
  body="protocol=1&installState=${INSTALL_STATE}"
  [[ -z "$INSTALLED_VERSION" ]] || body+="&installedVersion=${INSTALLED_VERSION}"
  if [[ -n "$RUN_ID" ]]; then
    body+="&runId=${RUN_ID}&runFrom=${RUN_FROM}&runTo=${RUN_TO}&runState=${RUN_STATE}&runStartedAt=${RUN_STARTED}"
    [[ -z "$RUN_STEP" ]] || body+="&runStep=${RUN_STEP}"
    [[ -z "$RUN_ERROR" ]] || body+="&runError=${RUN_ERROR}"
    [[ -z "$RUN_FINISHED" ]] || body+="&runFinishedAt=${RUN_FINISHED}"
    [[ -z "$RUN_BACKUP" ]] || body+="&runBackup=${RUN_BACKUP}"
  fi
  out="$(mktemp "${TMP_DIR:-${TMPDIR:-/tmp}}/hb.XXXXXX")" || return 1
  # 權杖只經標準輸入交給 curl（--config -），不出現在任何指令列上。printf 是 bash 的內建指令，不會另起程序。
  code="$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" |
    curl --config - -sS -o "$out" -w '%{http_code}' \
      --proto "$(proto_for "$API_URL")" --connect-timeout 5 --max-time 15 --max-filesize "$HEARTBEAT_MAX_BYTES" \
      --data-raw "$body" "${API_URL}/v1/updater/heartbeat" 2>/dev/null)" || code=000
  HB_HTTP="$code"
  if [[ "$code" != 200 ]] || (($(file_bytes "$out") > HEARTBEAT_MAX_BYTES)) || ! tr -d '\000' <"$out" | cmp -s - "$out"; then
    rm -f "$out"
    return 1
  fi
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^(serverVersion|action|request|version)=(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    case "$seen" in *",$key,"*) rm -f "$out"; return 1 ;; esac
    seen="${seen}${key},"
    case "$key" in
      serverVersion) valid_version "$value" || { rm -f "$out"; return 1; }; server="$value" ;;
      action)
        case "$value" in none | upgrade) action="$value" ;; *) rm -f "$out"; return 1 ;; esac
        ;;
      request) [[ "$value" =~ $RE_GUID ]] || { rm -f "$out"; return 1; }; request="$value" ;;
      version) valid_version "$value" || { rm -f "$out"; return 1; }; version="$value" ;;
    esac
  done <"$out"
  rm -f "$out"
  [[ -n "$server" ]] || return 1
  HB_SERVER_VERSION="$server"
  if [[ "$action" == upgrade ]]; then
    [[ -n "$request" && -n "$version" ]] || return 1
    HB_ACTION=upgrade
    HB_REQUEST="$request"
    HB_VERSION="$version"
  fi
}

heartbeat_background() {
  compute_install_for_heartbeat
  send_heartbeat || true
}

start_heartbeat_loop() {
  (
    while true; do
      sleep "$HEARTBEAT_SECONDS"
      heartbeat_background
    done
  ) >/dev/null 2>&1 &
  HB_PID=$!
  disown "$HB_PID" 2>/dev/null || true
}

stop_heartbeat_loop() {
  if [[ -n "$HB_PID" ]]; then
    kill "$HB_PID" 2>/dev/null || true
    HB_PID=""
  fi
}

# ---------------------------------------------------------------- 發行說明檔

# 下載到指定檔案；失敗回 1。--max-filesize 之外再量一次（分段傳輸的回應 curl 不一定擋得住）。
download_text() {
  local url="$1" dest="$2" proto="=https"
  [[ "$url" != http://* ]] || proto="=http"
  curl -fsS -L --proto "$proto" --proto-redir "$proto" --max-redirs 5 \
    --connect-timeout 10 --max-time 30 --max-filesize "$MANIFEST_MAX_BYTES" -o "$dest" "$url" 2>>"$LOG_FILE" || return 1
  (($(file_bytes "$dest") <= MANIFEST_MAX_BYTES)) || return 1
  tr -d '\000' <"$dest" | cmp -s - "$dest"
}

uses_ai_worker() {
  case ",$(env_get COMPOSE_PROFILES)," in *,ai-worker,*) return 0 ;; esac
  return 1
}

parse_manifest() {
  local file="$1" line key value seen=,
  M_format="" M_version="" M_commit="" M_min_from="" M_api="" M_backup="" M_ai_worker="" M_ai_egress=""
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ -n "$line" ]] || continue
    [[ "$line" =~ ^([a-z_]{1,32})=([^[:space:]]*)$ ]] || return 1
    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    case "$seen" in *",$key,"*) return 1 ;; esac
    seen="${seen}${key},"
    case "$key" in
      format) [[ "$value" == 1 ]] || return 1; M_format="$value" ;;
      version) valid_version "$value" || return 1; M_version="$value" ;;
      commit) [[ "$value" =~ $RE_COMMIT ]] || return 1; M_commit="$value" ;;
      min_from) valid_version "$value" || return 1; M_min_from="$value" ;;
      api) [[ "$value" =~ $RE_IMAGE ]] || return 1; M_api="$value" ;;
      backup) [[ "$value" =~ $RE_IMAGE ]] || return 1; M_backup="$value" ;;
      ai_worker) [[ "$value" =~ $RE_IMAGE ]] || return 1; M_ai_worker="$value" ;;
      ai_egress) [[ "$value" =~ $RE_IMAGE ]] || return 1; M_ai_egress="$value" ;;
    esac
  done <"$file"
  [[ -n "$M_format" && -n "$M_version" && -n "$M_commit" && -n "$M_min_from" && -n "$M_api" && -n "$M_backup" ]] || return 1
  if uses_ai_worker; then
    [[ -n "$M_ai_worker" && -n "$M_ai_egress" ]] || return 1
  fi
}

# 下載並解析 v<版本> 的說明檔。失敗時 MANIFEST_ERROR 是 manifest_unavailable 或 manifest_invalid。
fetch_manifest() {
  local version="$1" file
  file="$TMP_DIR/kumi-release.txt"
  rm -f "$file"
  if ! download_text "${BASE_URL}/v${version}/kumi-release.txt" "$file"; then
    MANIFEST_ERROR=manifest_unavailable
    return 1
  fi
  if ! parse_manifest "$file"; then
    MANIFEST_ERROR=manifest_invalid
    return 1
  fi
}

# 要換的映像檔：每行「compose 用的名字 digest」。
image_targets() {
  printf '%s %s\n' "${PROJECT}-api" "$M_api" "${PROJECT}-backup" "$M_backup"
  if uses_ai_worker; then
    printf '%s %s\n' "${PROJECT}-ai-worker" "$M_ai_worker" "${PROJECT}-ai-egress" "$M_ai_egress"
  fi
}

# ---------------------------------------------------------------- 升級的步驟

step_preflight() {
  set_step preflight
  compute_install
  [[ "$INSTALL_STATE" == ready ]] || { end_run rejected install_not_ready; return 1; }
  ORIG_COMMIT="$(git -C "$ROOT" rev-parse HEAD 2>/dev/null)" || { end_run rejected install_not_ready; return 1; }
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
  if ! git -C "$ROOT" fetch --no-tags "$REMOTE" "${tag}:${tag}" >>"$LOG_FILE" 2>&1 </dev/null; then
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
  done <<EOF
$(image_targets)
EOF
}

# 把工作目錄與映像檔換回升級之前的樣子（程式與映像檔，不碰資料）。
restore_previous() {
  local name rc=0
  git -C "$ROOT" checkout -q --detach "refs/tags/v${RUN_FROM}" >>"$LOG_FILE" 2>&1 </dev/null || rc=1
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
run_deploy() {
  bash "$ROOT/scripts/ops/deploy-local.sh" --no-build >>"$LOG_FILE" 2>&1 </dev/null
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

# 鎖被拿走：不動狀態檔（那是另一個執行的），只用心跳報一次「拒絕」。
report_busy() {
  local ts
  ts="$(now_epoch)"
  RUN_ID="$1" RUN_FROM="${INSTALLED_VERSION:-$UNKNOWN_VERSION}" RUN_TO="$2" RUN_STATE=rejected RUN_STEP="" RUN_ERROR=busy
  RUN_STARTED="$ts" RUN_FINISHED="$ts" RUN_BACKUP=""
  send_heartbeat || true
  log "另一個升級或部署正在跑，這次要求（v$2）被拒絕"
}

# 做一次升級（網頁的要求或主機上直接下的指令）。回傳 0 表示執行過（成敗看 RUN_STATE），2 表示鎖被拿走。
do_upgrade() {
  local ver="$1" run_id="$2" ts
  compute_install
  if ! acquire_lock; then
    report_busy "$run_id" "$ver"
    return 2
  fi
  rotate_log
  ts="$(now_epoch)"
  RUN_ID="$run_id" RUN_FROM="${INSTALLED_VERSION:-$UNKNOWN_VERSION}" RUN_TO="$ver" RUN_STATE=running RUN_STEP=preflight RUN_ERROR=""
  RUN_STARTED="$ts" RUN_FINISHED="" RUN_BACKUP=""
  save_state
  log "開始升級 v${RUN_FROM} → v${RUN_TO}（執行 ${RUN_ID}）"
  start_heartbeat_loop
  upgrade_flow
  stop_heartbeat_loop
  RUN_FINISHED="$(now_epoch)"
  save_state
  compute_install
  send_heartbeat || true
  rm -rf "$LOCK_DIR"
  LOCK_HELD=0
  return 0
}

# 啟動時上一次還是 running，又沒有別的程序拿著鎖：更新程式在中途被停掉，狀態不明，改成 failed／interrupted，不自動退回。
recover_interrupted() {
  load_state
  [[ "$RUN_STATE" == running ]] || return 0
  if [[ -d "$LOCK_DIR" ]] && lock_holder_alive; then
    return 0
  fi
  rm -rf "$LOCK_DIR"
  RUN_STATE=failed
  RUN_ERROR=interrupted
  RUN_FINISHED="$(now_epoch)"
  save_state
  log "上一次的升級（v${RUN_FROM} → v${RUN_TO}）執行到一半被停掉，標成 failed／interrupted：要人檢查（docs/OPERATIONS.md 第 21 節）"
}

# ---------------------------------------------------------------- 子指令：run、once、upgrade、prefetch

cmd_run() {
  local rc count=0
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
      do_upgrade "$HB_VERSION" "$HB_REQUEST"
      rc=$?
      # 做過一次就結束程序，讓 launchd／systemd 重啟成新版的腳本；鎖被拿走時繼續輪詢。
      ((rc == 2)) || return 0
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
  do_upgrade "$ver" "$(new_guid)"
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

cmd_prefetch() {
  local name ref head
  load_config
  init_state_dir
  trap cleanup EXIT
  UPDATER_ECHO=1
  require_docker
  compute_install
  [[ -n "$INSTALLED_VERSION" ]] || die "安裝目錄不在發行版的標籤上（${INSTALL_STATE}），沒有哪一版可以拉。"
  acquire_lock || die "另一個升級或部署正在跑（鎖 ${LOCK_DIR}）。"
  fetch_manifest "$INSTALLED_VERSION" || die "說明檔有問題（${MANIFEST_ERROR}）：${BASE_URL}/v${INSTALLED_VERSION}/kumi-release.txt"
  head="$(git -C "$ROOT" rev-parse HEAD)"
  [[ "$M_version" == "$INSTALLED_VERSION" && "$M_commit" == "$head" ]] || die "說明檔的版本或提交和目前的工作目錄不同，不拉。"
  while read -r name ref; do
    info "拉 $ref"
    docker pull "$ref" </dev/null || die "拉不下來：$ref"
    docker tag "$ref" "$name" || die "標不起來：$name"
  done <<EOF
$(image_targets)
EOF
  info "完成。接著執行：bash scripts/ops/deploy-local.sh --no-build"
}

# ---------------------------------------------------------------- 子指令：install、uninstall、status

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
      printf '上一次升級失敗（%s）：看 %s，升級前的備份是 %s（docs/OPERATIONS.md 第 21 節）\n' "${RUN_ERROR:-未知}" "$LOG_FILE" "${RUN_BACKUP:-（沒有）}"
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
  if [[ -d "$LOCK_DIR" ]] && lock_holder_alive; then
    printf '鎖：有人拿著（升級或部署正在跑）\n'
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
    uninstall) cmd_uninstall ;;
    -h | --help | "") usage ;;
    *) usage >&2; die "不認得的子指令「${cmd}」。" ;;
  esac
}

# 和 main 寫在同一行：git checkout 換掉這個檔案時，bash 不會接著讀到換了一半的內容。
main "$@"; exit $?
