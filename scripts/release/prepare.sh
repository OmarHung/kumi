#!/bin/bash
# 準備發行一版：檢查版本號、改 src/PmTool.Api/PmTool.Api.csproj 的 <Version>、沒有發行說明就建一份範本，
# 然後印出接下來的步驟。它不提交、不打標籤、不推送：推送要先經過 repo 擁有者當次同意（docs/deployment/releases.md）。
# 用法：bash scripts/release/prepare.sh <版本>   （例如 0.2.0，不帶 v）
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
CSPROJ="$ROOT/src/PmTool.Api/PmTool.Api.csproj"

[[ $# -eq 1 ]] || release_die "用法：prepare.sh <版本>（例如 0.2.0）"
version="$1"
is_release_version "$version" || release_die "版本「${version}」不是 主.次.修（例如 0.2.0，不帶 v）。"
[[ -f "$CSPROJ" ]] || release_die "找不到 ${CSPROJ}。"

current="$(sed -n -E 's|^[[:space:]]*<Version>([^<]*)</Version>[[:space:]]*$|\1|p' "$CSPROJ" | head -n 1)"
[[ -n "$current" ]] || release_die "$CSPROJ 裡沒有 <Version>。"
is_release_version "$current" || release_die "$CSPROJ 現在的 <Version>「${current}」不是 主.次.修。"
version_is_newer "$version" "$current" || release_die "版本 $version 要比現在的 $current 新。"

# 先換成暫存檔再取代，中途失敗不會留下寫了一半的檔案。
tmp="$(mktemp "$CSPROJ.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
sed -E "s|<Version>[^<]*</Version>|<Version>$version</Version>|" "$CSPROJ" >"$tmp"
cat "$tmp" >"$CSPROJ"

notes="$ROOT/docs/releases/$version.md"
if [[ -e "$notes" ]]; then
  notes_state="已經有 docs/releases/$version.md，沒有動它。"
else
  mkdir -p "$ROOT/docs/releases"
  cat >"$notes" <<NOTES
# Kumi $version

<!-- 給自架的人看。公開的文件：不寫內部資訊（客戶、公司、試用環境、還沒修好的安全問題）。 -->

## 新增與改變

- （一句話說一件事）

## 升級時要注意

- （需要手動做的事、設定的變更；沒有就寫「沒有」）

## 可以直接升級過來的最舊版本

見這一版的 \`kumi-release.txt\` 裡的 \`min_from\`（來自 \`src/PmTool.Api/PmTool.Api.csproj\` 的 \`<KumiMinUpgradeFrom>\`）。
NOTES
  notes_state="建了 docs/releases/$version.md 的範本，要自己寫完。"
fi

cat <<EOF2
已把 $CSPROJ 的 <Version> 從 $current 改成 ${version}。
$notes_state

接下來（這支腳本不會替你做）：
  1. 寫完 docs/releases/$version.md（不能是範本原樣）。
  2. 這一版若不能從舊版直接升級，改 src/PmTool.Api/PmTool.Api.csproj 的 <KumiMinUpgradeFrom>。
  3. 跑完整的檢查（dotnet test、web 的檢查），確認在 main 上、工作目錄是乾淨的。
  4. 提交：git commit -am "chore: 發行 $version"（記得 git add docs/releases/$version.md）。
  5. 打標籤：git tag -a v$version -m "Kumi $version"
  6. 推送前先取得 repo 擁有者當次的同意，再推 main 與標籤：
       git push origin main
       git push origin v$version
     推標籤會觸發 .github/workflows/release.yml（建映像檔、建 GitHub Release）。
EOF2
