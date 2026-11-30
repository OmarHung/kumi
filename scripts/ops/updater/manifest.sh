#!/bin/bash
# shellcheck shell=bash disable=SC2034,SC2154
# 發行說明檔（kumi-release.txt）的下載與解析。
# 由 updater.sh 在一開始就全部載入（不單獨執行）。見 updater.sh 開頭的說明：升級時 git checkout 會換掉這些檔案，
# 所以載入一定要在任何升級動作之前做完，不然會讀到新舊混合的內容。

# ---------------------------------------------------------------- 發行說明檔

# 下載到指定檔案；失敗回 1。--max-filesize 之外再量一次（分段傳輸的回應 curl 不一定擋得住）。
download_text() {
  local url="$1" dest="$2" proto="=https"
  [[ "$url" != http://* ]] || proto="=http"
  curl -q -fsS -L --proto "$proto" --proto-redir "$proto" --max-redirs 5 \
    --connect-timeout 10 --max-time 30 --max-filesize "$MANIFEST_MAX_BYTES" -o "$dest" "$url" 2>>"$LOG_FILE" || return 1
  (($(file_bytes "$dest") <= MANIFEST_MAX_BYTES)) || return 1
  tr -d '\000' <"$dest" | cmp -s - "$dest"
}

# 映像檔的格式對、而且在 UPDATER_IMAGE_PREFIX 底下（前綴以 / 結尾，ghcr.io/example-evil/ 不會算在 ghcr.io/example/ 裡）。
image_ref_ok() {
  [[ "$1" =~ $RE_IMAGE && "$1" == "$IMAGE_PREFIX"* ]]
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
      api) image_ref_ok "$value" || return 1; M_api="$value" ;;
      backup) image_ref_ok "$value" || return 1; M_backup="$value" ;;
      ai_worker) image_ref_ok "$value" || return 1; M_ai_worker="$value" ;;
      ai_egress) image_ref_ok "$value" || return 1; M_ai_egress="$value" ;;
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

# 拉下來的映像檔是從說明檔寫的那個提交建出來的嗎？用映像檔自己的 label（release.yml 建置時寫進去）和說明檔的 commit 比。
# 不符（或沒有這個 label）就不能用：digest 本身只證明「這是某個映像檔」，沒有證明它來自這一版的原始碼。
check_image_revision() {
  local ref="$1" revision
  revision="$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$ref" 2>>"$LOG_FILE" </dev/null)" || return 1
  [[ "$revision" == "$M_commit" ]]
}
