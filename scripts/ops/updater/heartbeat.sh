#!/bin/bash
# shellcheck shell=bash disable=SC2034,SC2154
# 更新程式的心跳（送給 api 與解析回應）。
# 由 updater.sh 在一開始就全部載入（不單獨執行）。見 updater.sh 開頭的說明：升級時 git checkout 會換掉這些檔案，
# 所以載入一定要在任何升級動作之前做完，不然會讀到新舊混合的內容。

# ---------------------------------------------------------------- 心跳

# api 在本機（回送位址）？
api_is_local() {
  case "${API_URL#*://}" in
    127.0.0.1 | 127.0.0.1:* | localhost | localhost:* | "[::1]" | "[::1]":*) return 0 ;;
  esac
  return 1
}

# 用目前的 RUN_*、INSTALL_STATE 送一次心跳，解析回應到 HB_*。回應的每個值都嚴格檢查，不合就整個當作無效。
send_heartbeat() {
  local body out code line key value seen=,
  local action="" request="" version="" server="" proxy_opts=()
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
  api_is_local && proxy_opts=(--noproxy '*')
  out="$(mktemp "${TMP_DIR:-${TMPDIR:-/tmp}}/hb.XXXXXX")" || return 1
  # 權杖只經標準輸入交給 curl（--config -），不出現在任何指令列上。printf 是 bash 的內建指令，不會另起程序。
  # -q 一定要放第一個：不讀 ~/.curlrc（那裡可以改掉 proxy、header、輸出位置）。
  # 對本機的 api 不走代理（環境的 http_proxy 會讓權杖繞到別處去）；遠端的 api 照環境的設定。
  code="$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" |
    curl -q --config - -sS -o "$out" -w '%{http_code}' ${proxy_opts[@]+"${proxy_opts[@]}"} \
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
  local parent=$$
  (
    while true; do
      sleep "$HEARTBEAT_SECONDS"
      # 主程序被 kill -9 殺掉時沒機會停掉這個迴圈（trap 不會跑）：不確認的話它會一直回報「還在跑」，api 以為升級還在進行。
      # 子 shell 裡的 $PPID 是主程序的父程序，所以用進入子 shell 之前記下的主程序 pid。
      kill -0 "$parent" 2>/dev/null || exit 0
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
