#!/bin/bash
# shellcheck shell=bash disable=SC2034,SC2154
# 更新程式的常數、設定與小工具。
# 由 updater.sh 在一開始就全部載入（不單獨執行）。見 updater.sh 開頭的說明：升級時 git checkout 會換掉這些檔案，
# 所以載入一定要在任何升級動作之前做完，不然會讀到新舊混合的內容。

readonly LABEL="kumi.updater.${PROJECT}"
readonly UNIT="kumi-updater-${PROJECT}.service"
readonly STATE_DIR="$ROOT/data/updater"
readonly STATE_FILE="$STATE_DIR/state"
readonly LOG_FILE="$STATE_DIR/updater.log"
# 鎖在 lib.sh（和 deploy-local.sh、restore.sh 共用）：OPS_LOCK_DIR 就是這個資料夾。
readonly LOCK_DIR="$STATE_DIR/lock"
readonly HISTORY_FILE="$STATE_DIR/history"
readonly SEEN_FILE="$STATE_DIR/seen-requests"
readonly LAUNCHD_LOG_FILE="$STATE_DIR/launchd.log"
readonly TEMPLATE_DIR="$ROOT/deploy/updater"
readonly DEFAULT_RELEASE_BASE_URL="https://github.com/OmarHung/kumi/releases/download"
readonly LOG_MAX_BYTES=1048576
readonly MANIFEST_MAX_BYTES=4096
readonly HEARTBEAT_MAX_BYTES=4096
readonly UNKNOWN_VERSION=0.0.0
# 設定錯誤的結束代碼（sysexits 的 EX_CONFIG）。systemd 的範本用 RestartPreventExitStatus=78 擋掉重啟迴圈。
readonly EX_CONFIG=78
# launchd 沒辦法依結束代碼決定要不要重啟（KeepAlive 只有「一律」或「只在失敗時」，而我們要的是升級完正常結束也要重啟，
# 才換得成新版的腳本），所以 run 遇到設定錯誤先等這麼久再結束：重啟的頻率降到每 5 分鐘一次，不會一直吃資源與洗記錄。
readonly CONFIG_ERROR_DEFAULT_SECONDS=300
# 網頁的要求才受的限制（在主機上手動 upgrade 不受限）：同一版失敗之後的冷卻、24 小時內的次數、記得的要求編號數。
readonly COOLDOWN_SECONDS=3600
readonly ATTEMPT_WINDOW_SECONDS=86400
readonly MAX_WEB_ATTEMPTS=3
readonly SEEN_KEEP=50
readonly HISTORY_KEEP=200
readonly HISTORY_SHOW=5
# 映像檔一律要來自這個前綴（說明檔是從網路來的，不信任它指到別的註冊中心）。
readonly DEFAULT_IMAGE_PREFIX="ghcr.io/omarhung/"

# 每個值都用嚴格的正規式檢查：api 的回應、說明檔、狀態檔裡的東西都不信任，也絕不 eval 或 source。
readonly RE_VERSION='^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$'
readonly RE_GUID='^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
readonly RE_COMMIT='^[0-9a-f]{40}$'
# 第一個字元不能是 -：這個值會交給 docker pull，不能被當成選項。
readonly RE_IMAGE='^[a-z0-9][a-z0-9.-]*(:[0-9]+)?(/[a-z0-9._-]+)+@sha256:[0-9a-f]{64}$'
readonly RE_IMAGE_PREFIX='^[a-z0-9][a-z0-9.-]*(:[0-9]+)?(/[a-z0-9._-]+)+/?$'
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
IMAGE_PREFIX="$DEFAULT_IMAGE_PREFIX"
ALLOW_INSECURE=0
HEARTBEAT_SECONDS=5
IDLE_SECONDS=10
VERIFY_SECONDS=60
VERIFY_INTERVAL=2
RUN_ITERATIONS=0
# run 才設成 1：設定錯誤時先等一下再結束（見 EX_CONFIG 的說明）。
CONFIG_ERROR_PAUSE=0

# 狀態
RUN_ID="" RUN_FROM="" RUN_TO="" RUN_STATE="" RUN_STEP="" RUN_ERROR="" RUN_STARTED="" RUN_FINISHED="" RUN_BACKUP=""
INSTALL_STATE=unknown
INSTALLED_VERSION=""
HB_HTTP="" HB_ACTION=none HB_REQUEST="" HB_VERSION="" HB_SERVER_VERSION=""
M_format="" M_version="" M_commit="" M_min_from="" M_api="" M_backup="" M_ai_worker="" M_ai_egress=""
MANIFEST_ERROR=""
ROLLBACK_TAGGED=""
HB_PID=""
TMP_DIR=""
ORIG_COMMIT=""
# 這次執行是網頁的要求（web）還是主機上手動下的（manual）。
RUN_SOURCE=manual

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

# ---------------------------------------------------------------- 設定

# 間隔與逾時至少 1 秒：0 會變成不睡覺的迴圈。不是數字或是 0 都用預設值。
positive_or_default() {
  local value="$1" default="$2"
  if [[ "$value" =~ $RE_DIGITS ]] && ((10#$value > 0)); then printf '%s' "$((10#$value))"; else printf '%s' "$default"; fi
}

# 次數：0 有意義（不限），所以另外一個函式。
count_or_default() {
  local value="$1" default="$2"
  if [[ "$value" =~ $RE_DIGITS ]]; then printf '%s' "$((10#$value))"; else printf '%s' "$default"; fi
}

# 設定類的錯誤（沒有權杖、格式不對、網址不對、狀態資料夾寫不進去）：結束代碼 78，重試也不會好，不該被服務管理員一直重啟。
config_die() {
  printf '錯誤：%s\n' "$*" >&2
  if ((CONFIG_ERROR_PAUSE == 1)); then
    sleep "$(positive_or_default "${UPDATER_CONFIG_ERROR_SECONDS:-}" "$CONFIG_ERROR_DEFAULT_SECONDS")"
  fi
  exit "$EX_CONFIG"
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
  RUN_ITERATIONS="$(count_or_default "${UPDATER_RUN_ITERATIONS:-}" 0)"
  IMAGE_PREFIX="$(env_get UPDATER_IMAGE_PREFIX "$DEFAULT_IMAGE_PREFIX")"

  [[ -z "$TOKEN" || "$TOKEN" =~ $RE_TOKEN ]] || config_die "UPDATER_TOKEN 的格式不對（要是 kup_ 加 43 個字元）：刪掉那一行再執行 bash scripts/ops/updater.sh install。"
  [[ "$REMOTE" =~ $RE_REMOTE ]] || config_die "UPDATER_GIT_REMOTE 只能用英文字母、數字、. _ -。"
  [[ "$API_URL" =~ $RE_HOST_URL ]] || config_die "UPDATER_API_URL 不是 http(s)://主機[:連接埠] 的格式。"
  # 權杖會送到這個網址：http 只在本機（回送位址）或明講 UPDATER_ALLOW_INSECURE=1 時允許。
  host_url="${API_URL#*://}"
  if [[ "$API_URL" == http://* && "$ALLOW_INSECURE" != 1 ]]; then
    case "$host_url" in
      127.0.0.1 | 127.0.0.1:* | localhost | localhost:* | "[::1]" | "[::1]":*) ;;
      *) config_die "UPDATER_API_URL 用 http 連到本機以外的主機：權杖會明文送出。改用 https，或明確設定 UPDATER_ALLOW_INSECURE=1（只在演練用）。" ;;
    esac
  fi
  [[ "$IMAGE_PREFIX" =~ $RE_IMAGE_PREFIX ]] || config_die "UPDATER_IMAGE_PREFIX 的格式不對（例如 ghcr.io/owner/）。"
  [[ "$IMAGE_PREFIX" == */ ]] || IMAGE_PREFIX="${IMAGE_PREFIX}/"
  base="$BASE_URL"
  [[ "$base" =~ $RE_BASE_URL ]] || config_die "UPDATER_RELEASE_BASE_URL 的格式不對。"
  if [[ "$base" == http://* && "$ALLOW_INSECURE" != 1 ]]; then
    config_die "UPDATER_RELEASE_BASE_URL 要用 https（演練時設 UPDATER_ALLOW_INSECURE=1 才允許 http）。"
  fi
}

require_token() {
  [[ -n "$TOKEN" ]] || config_die "UPDATER_TOKEN 還沒設定（${ENV_FILE}）。先執行 bash scripts/ops/updater.sh install。"
}

# curl 的 --proto：https 的網址只收 https；http 的網址（已經在 load_config 確認允許）只收 http。
proto_for() {
  case "$1" in
    https://*) printf '=https' ;;
    *) printf '=http' ;;
  esac
}
