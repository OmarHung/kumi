#!/bin/bash
# 產生發行說明檔 kumi-release.txt（格式見 docs/deployment/releases.md）寫到標準輸出。
# 用法：bash scripts/release/write-manifest.sh <版本> <提交> <min_from> <放 digest 的資料夾> <registry 前綴>
#   版本        0.2.0（不帶 v）
#   提交        標籤指到的提交，40 碼小寫十六進位
#   min_from    可以直接升級過來的最舊版本
#   資料夾      裡面有 kumi-api.digest、kumi-backup.digest、kumi-ai-worker.digest、kumi-ai-egress.digest，
#               每個檔案一行 sha256:<64 碼>（build-push-action 的 digest 輸出）
#   registry 前綴 例如 ghcr.io/omarhung（小寫）
# 每個值先檢查格式，任何一個不合就什麼都不印、以非 0 結束：更新程式會拿這份檔案決定要拉什麼映像檔。
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[[ $# -eq 5 ]] || release_die "用法：write-manifest.sh <版本> <提交> <min_from> <放 digest 的資料夾> <registry 前綴>"
version="$1"
commit="$2"
min_from="$3"
digest_dir="$4"
prefix="$5"

is_release_version "$version" || release_die "版本「${version}」不是 主.次.修。"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || release_die "提交「${commit}」不是 40 碼小寫十六進位。"
is_release_version "$min_from" || release_die "min_from「${min_from}」不是 主.次.修。"
if version_is_newer "$min_from" "$version"; then
  release_die "min_from（${min_from}）比版本（${version}）新。"
fi
[[ -d "$digest_dir" ]] || release_die "找不到放 digest 的資料夾：$digest_dir"
[[ "$prefix" =~ ^[a-z0-9.-]+(:[0-9]+)?(/[a-z0-9._-]+)+$ ]] ||
  release_die "registry 前綴「${prefix}」格式不對（要全小寫，例如 ghcr.io/owner）。"

# 讀一個映像檔的 digest，印出完整的參照。
image_ref() {
  local name="$1" file digest
  file="$digest_dir/$name.digest"
  [[ -f "$file" ]] || release_die "缺少 ${file}。"
  digest="$(head -n 1 "$file" | tr -d '\r')"
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || release_die "$file 的內容不是 sha256:<64 碼小寫十六進位>。"
  printf '%s/%s@%s' "$prefix" "$name" "$digest"
}

api="$(image_ref kumi-api)"
backup="$(image_ref kumi-backup)"
ai_worker="$(image_ref kumi-ai-worker)"
ai_egress="$(image_ref kumi-ai-egress)"

printf 'format=1\nversion=%s\ncommit=%s\nmin_from=%s\napi=%s\nbackup=%s\nai_worker=%s\nai_egress=%s\n' \
  "$version" "$commit" "$min_from" "$api" "$backup" "$ai_worker" "$ai_egress"
