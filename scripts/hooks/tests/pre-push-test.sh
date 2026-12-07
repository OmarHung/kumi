#!/bin/bash
# pre-push 掛鉤的測試：在暫存的 git repo 裡模擬推送，確認它和 CI 一樣用推送前（基準提交）的掃描腳本與允許清單。
# 用法：bash scripts/hooks/tests/pre-push-test.sh
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
HOOK="$ROOT/scripts/hooks/pre-push"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
# 開發者自己設的名單與允許清單不能影響結果
unset KUMI_SCAN_ALLOWLIST KUMI_SCAN_PRIVATE_TERMS

passed=0
failed=0
ok() { passed=$((passed + 1)); echo "  通過：$1"; }
bad() { failed=$((failed + 1)); echo "  失敗：$1"; }

# 假私鑰的標頭拆成兩段寫，這支測試自己才不會被掃描擋下
FAKE_KEY='-----''BEGIN RSA PRIVATE KEY-----'
ALLOW_FAKE_KEY='tests/Fake.cs  private-key  -----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----'

git_in() { # git_in <repo> <git 的參數...>：不跑使用者全域的 hook、不簽章
  local repo="$1"; shift
  git -C "$repo" -c core.hooksPath=/dev/null -c commit.gpgsign=false \
    -c user.name=example -c user.email=dev@example.com "$@"
}
commit_all() { # commit_all <repo> <訊息>：提交全部並印出提交編號
  git_in "$1" add -A && git_in "$1" commit -q -m "$2" && git_in "$1" rev-parse HEAD
}
new_repo() { # new_repo <名稱> [with-scanner]：建一個 repo，第一個提交是基準
  local repo="$WORK/$1"
  mkdir -p "$repo/scripts" "$repo/tests"
  git_in "$repo" init -q -b main
  echo "example" >"$repo/README.md"
  if [ "${2:-}" = "with-scanner" ]; then add_scanner "$repo"; fi
  commit_all "$repo" "chore: 基準" >/dev/null
}
add_scanner() {
  cp "$ROOT/scripts/precommit-scan.sh" "$1/scripts/"
  cp "$ROOT/scripts/precommit-scan-allowlist.txt" "$1/scripts/"
}
# 模擬 git 呼叫 pre-push：push <repo> <遠端原本的提交> <要推的提交>，結束代碼是掛鉤的
push() {
  (cd "$1" && printf 'refs/heads/main %s refs/heads/main %s\n' "$3" "$2" \
    | bash "$HOOK" origin >"$WORK/out" 2>"$WORK/err")
}
expect_blocked() { # expect_blocked <名稱> <repo> <基準> <頂端> [stderr 要有的字]
  if push "$2" "$3" "$4"; then bad "$1（應該擋下卻放行了）"; return; fi
  if [ -n "${5:-}" ] && ! grep -q "$5" "$WORK/err"; then bad "$1（訊息沒有提到「$5」）"; return; fi
  ok "$1"
}
expect_allowed() { # expect_allowed <名稱> <repo> <基準> <頂端>
  if push "$2" "$3" "$4"; then ok "$1"; else bad "$1（$(cat "$WORK/err")）"; fi
}

echo "pre-push"

# 同一次推送才把假值加進允許清單：CI 用推送前的允許清單，所以本機也要擋下
new_repo same-push with-scanner
repo="$WORK/same-push"
base="$(git_in "$repo" rev-parse HEAD)"
echo "var secret = \"$FAKE_KEY\";" >"$repo/tests/Fake.cs"
echo "$ALLOW_FAKE_KEY" >>"$repo/scripts/precommit-scan-allowlist.txt"
tip="$(commit_all "$repo" "test: 假私鑰與允許清單一起加")"
expect_blocked "同一次推送才加進允許清單的值不算數" "$repo" "$base" "$tip" "推送前"

# 允許清單的那一行已經在推送前的基準裡：放行
new_repo allowed-earlier with-scanner
repo="$WORK/allowed-earlier"
echo "$ALLOW_FAKE_KEY" >>"$repo/scripts/precommit-scan-allowlist.txt"
base="$(commit_all "$repo" "chore: 先放行假私鑰")"
echo "var secret = \"$FAKE_KEY\";" >"$repo/tests/Fake.cs"
tip="$(commit_all "$repo" "test: 假私鑰")"
expect_allowed "基準的允許清單已經有那一行就放行" "$repo" "$base" "$tip"

# 拆成兩段寫的假私鑰比對不到，不用允許清單
new_repo split-key with-scanner
repo="$WORK/split-key"
base="$(git_in "$repo" rev-parse HEAD)"
echo 'var secret = "-----" + "BEGIN RSA PRIVATE KEY-----";' >"$repo/tests/Fake.cs"
tip="$(commit_all "$repo" "test: 拆開寫的假私鑰")"
expect_allowed "拆成兩段寫的假私鑰不用允許清單" "$repo" "$base" "$tip"

# 基準還沒有掃描腳本（例如很舊的分支）：改用這次推送的那一份，照樣會掃
new_repo no-scanner
repo="$WORK/no-scanner"
base="$(git_in "$repo" rev-parse HEAD)"
add_scanner "$repo"
echo "var secret = \"$FAKE_KEY\";" >"$repo/tests/Fake.cs"
tip="$(commit_all "$repo" "chore: 加上掃描與假私鑰")"
expect_blocked "基準沒有掃描腳本時用這次的照樣會擋" "$repo" "$base" "$tip"

# 找不到基準（遠端的提交本機沒有、也沒有遠端的 main）：擋下
expect_blocked "找不到基準就擋下" "$repo" "1111111111111111111111111111111111111111" "$tip" "找不到比對的基準"

echo
echo "通過 ${passed}，失敗 ${failed}"
[ "$failed" -eq 0 ]
