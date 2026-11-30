#!/bin/bash
# 發行腳本的測試：write-manifest.sh（好的與各種壞的輸入）與 prepare.sh（在暫存的複本上跑，不動 repo 的檔案）。
# 用法：bash scripts/release/tests/release-test.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

passed=0
failed=0
ok() { passed=$((passed + 1)); echo "  通過：$1"; }
bad() { failed=$((failed + 1)); echo "  失敗：$1"; }
# 條件成立就通過：check <名稱> <測試指令...>
check() {
  local name="$1"; shift
  if "$@"; then ok "${name}"; else bad "${name}"; fi
}

# 預期成功：expect_ok <名稱> <指令...>
expect_ok() {
  local name="$1"; shift
  if "$@" >"$WORK/out" 2>"$WORK/err"; then ok "$name"; else bad "${name}（$(cat "$WORK/err")）"; fi
}
# 預期失敗（非 0）而且標準輸出什麼都沒有：expect_fail <名稱> <指令...>
expect_fail() {
  local name="$1"; shift
  if "$@" >"$WORK/out" 2>"$WORK/err"; then
    bad "${name}（應該失敗卻成功了）"
  elif [[ -s "$WORK/out" ]]; then
    bad "${name}（失敗時不該有輸出）"
  else
    ok "$name"
  fi
}

COMMIT="0123456789abcdef0123456789abcdef01234567"
HEX_A="$(printf 'a%.0s' $(seq 64))"
HEX_B="$(printf 'b%.0s' $(seq 64))"
HEX_C="$(printf 'c%.0s' $(seq 64))"
HEX_D="$(printf 'd%.0s' $(seq 64))"

make_digests() {
  local dir="$1"
  mkdir -p "$dir"
  printf 'sha256:%s\n' "$HEX_A" >"$dir/kumi-api.digest"
  printf 'sha256:%s\n' "$HEX_B" >"$dir/kumi-backup.digest"
  printf 'sha256:%s\n' "$HEX_C" >"$dir/kumi-ai-worker.digest"
  printf 'sha256:%s\n' "$HEX_D" >"$dir/kumi-ai-egress.digest"
}

MANIFEST="$ROOT/scripts/release/write-manifest.sh"

echo "write-manifest.sh"
make_digests "$WORK/d"
expect_ok "好的輸入" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/example
expected="format=1
version=0.2.0
commit=$COMMIT
min_from=0.1.0
api=ghcr.io/example/kumi-api@sha256:$HEX_A
backup=ghcr.io/example/kumi-backup@sha256:$HEX_B
ai_worker=ghcr.io/example/kumi-ai-worker@sha256:$HEX_C
ai_egress=ghcr.io/example/kumi-ai-egress@sha256:$HEX_D"
if [[ "$(bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/example)" == "$expected" ]]; then
  ok "輸出的內容和格式"
else
  bad "輸出的內容和格式"
fi
expect_ok "min_from 等於版本" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.2.0 "$WORK/d" ghcr.io/example
expect_ok "registry 帶連接埠" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/d" localhost:5055/kumi

expect_fail "參數不夠" bash "$MANIFEST" 0.2.0 "$COMMIT"
expect_fail "版本帶 v" bash "$MANIFEST" v0.2.0 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/example
expect_fail "版本只有兩段" bash "$MANIFEST" 0.2 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/example
expect_fail "版本有前導的 0" bash "$MANIFEST" 0.02.0 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/example
expect_fail "版本帶預發行標記" bash "$MANIFEST" 0.2.0-rc1 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/example
expect_fail "提交太短" bash "$MANIFEST" 0.2.0 0123abc 0.1.0 "$WORK/d" ghcr.io/example
expect_fail "提交有大寫" bash "$MANIFEST" 0.2.0 "$(printf %s "$COMMIT" | tr a-f A-F)" 0.1.0 "$WORK/d" ghcr.io/example
expect_fail "min_from 格式不對" bash "$MANIFEST" 0.2.0 "$COMMIT" latest "$WORK/d" ghcr.io/example
expect_fail "min_from 比版本新" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.3.0 "$WORK/d" ghcr.io/example
expect_fail "資料夾不存在" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/nope" ghcr.io/example
expect_fail "registry 有大寫" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io/Example
expect_fail "registry 沒有路徑" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/d" ghcr.io
expect_fail "registry 有空白" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/d" "ghcr.io/exa mple"

make_digests "$WORK/missing"; rm "$WORK/missing/kumi-ai-egress.digest"
expect_fail "缺一個 digest 檔" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/missing" ghcr.io/example
make_digests "$WORK/short"; printf 'sha256:abc\n' >"$WORK/short/kumi-api.digest"
expect_fail "digest 太短" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/short" ghcr.io/example
make_digests "$WORK/nopfx"; printf '%s\n' "$HEX_A" >"$WORK/nopfx/kumi-backup.digest"
expect_fail "digest 沒有 sha256: 前綴" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/nopfx" ghcr.io/example
make_digests "$WORK/upper"; printf 'sha256:%s\n' "$(printf %s "$HEX_A" | tr a-f A-F)" >"$WORK/upper/kumi-ai-worker.digest"
expect_fail "digest 有大寫" bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/upper" ghcr.io/example
make_digests "$WORK/inject"; printf 'sha256:%s\nevil=1\n' "$HEX_A" >"$WORK/inject/kumi-api.digest"
if bash "$MANIFEST" 0.2.0 "$COMMIT" 0.1.0 "$WORK/inject" ghcr.io/example 2>/dev/null | grep -q '^evil='; then
  bad "digest 檔多出來的行不能進輸出"
else
  ok "digest 檔多出來的行不能進輸出"
fi

echo "prepare.sh"
# 在暫存的複本上跑：腳本從自己的位置找 repo 的根目錄，所以複本裡的檔案才是被改的。
make_fake_repo() {
  local dir="$1" version="$2"
  mkdir -p "$dir/scripts/release" "$dir/src/PmTool.Api"
  cp "$ROOT/scripts/release/lib.sh" "$ROOT/scripts/release/prepare.sh" "$dir/scripts/release/"
  cat >"$dir/src/PmTool.Api/PmTool.Api.csproj" <<CSPROJ
<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup>
    <Version>$version</Version>
    <KumiMinUpgradeFrom>0.1.0</KumiMinUpgradeFrom>
  </PropertyGroup>
</Project>
CSPROJ
}
fake_version() { sed -n -E 's|^.*<Version>([^<]*)</Version>.*$|\1|p' "$1/src/PmTool.Api/PmTool.Api.csproj"; }

repo="$WORK/repo"; make_fake_repo "$repo" 0.1.0
PREPARE="$repo/scripts/release/prepare.sh"
expect_ok "新的版本" bash "$PREPARE" 0.2.0
check "csproj 的 <Version> 改成新版" test "$(fake_version "$repo")" = "0.2.0"
check "不動 KumiMinUpgradeFrom" grep -q '<KumiMinUpgradeFrom>0.1.0<' "$repo/src/PmTool.Api/PmTool.Api.csproj"
check "建了發行說明的範本" test -s "$repo/docs/releases/0.2.0.md"
check "印出下一步（標籤）" grep -q 'git tag -a v0.2.0' "$WORK/out"

# 已經有發行說明就不覆蓋。
echo "我寫好的內容" >"$repo/docs/releases/0.3.0.md"
expect_ok "已有發行說明" bash "$PREPARE" 0.3.0
check "不覆蓋既有的發行說明" test "$(cat "$repo/docs/releases/0.3.0.md")" = "我寫好的內容"

# 壞的輸入：失敗而且不改檔案。
before="$(cat "$repo/src/PmTool.Api/PmTool.Api.csproj")"
expect_fail "和現在一樣的版本" bash "$PREPARE" 0.3.0
expect_fail "比現在舊的版本" bash "$PREPARE" 0.2.5
expect_fail "格式不對" bash "$PREPARE" 0.4
expect_fail "帶 v" bash "$PREPARE" v0.4.0
expect_fail "沒有參數" bash "$PREPARE"
check "失敗時不改 csproj" test "$(cat "$repo/src/PmTool.Api/PmTool.Api.csproj")" = "$before"

# 數字比較不是字串比較。
repo2="$WORK/repo2"; make_fake_repo "$repo2" 0.9.0
expect_ok "0.10.0 比 0.9.0 新" bash "$repo2/scripts/release/prepare.sh" 0.10.0
repo3="$WORK/repo3"; make_fake_repo "$repo3" 0.10.0
expect_fail "0.9.0 比 0.10.0 舊" bash "$repo3/scripts/release/prepare.sh" 0.9.0

repo4="$WORK/repo4"; make_fake_repo "$repo4" 0.1.0; sed -i.bak '/<Version>/d' "$repo4/src/PmTool.Api/PmTool.Api.csproj"
expect_fail "csproj 沒有 <Version>" bash "$repo4/scripts/release/prepare.sh" 0.2.0

# 腳本不碰 git：複本不是 git 目錄也跑得起來（上面都是），而且不留下暫存檔。
leftovers=("$repo"/src/PmTool.Api/PmTool.Api.csproj.*)
check "不留下暫存檔" test ! -e "${leftovers[0]}"

echo
echo "通過 ${passed}、失敗 $failed"
[[ "$failed" -eq 0 ]]
