#!/bin/bash
# scripts/ops/lib.sh 的 compose()：安裝目錄有 compose.override.yaml 時一起讀，沒有時只讀 compose.yaml。
# 用假的 docker 記下參數，不碰真的 Docker。要在 macOS 的 /bin/bash 3.2 上過：bash scripts/ops/tests/lib-compose-test.sh
set -euo pipefail

PASS=0
FAIL=0
pass() { PASS=$((PASS + 1)); }
fail() {
  FAIL=$((FAIL + 1))
  printf '失敗：%s（%s）\n' "$1" "$2" >&2
}
assert_contains() { case "$1" in *"$2"*) pass ;; *) fail "$3" "找不到「$2」" ;; esac; }
assert_not_contains() { case "$1" in *"$2"*) fail "$3" "不該出現「$2」" ;; *) pass ;; esac; }

SOURCE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
# lib.sh 用 pwd -P 找 repo 根目錄：macOS 的 /var 是 /private/var 的連結，比對的路徑也要解開。
TMP="$(cd "$(mktemp -d)" && pwd -P)"
trap 'rm -rf "$TMP"' EXIT

# 假的安裝目錄：只放 lib.sh 需要的檔案。
ROOT_DIR="$TMP/install"
mkdir -p "$ROOT_DIR/scripts/ops" "$TMP/bin"
cp "$SOURCE_ROOT/scripts/ops/lib.sh" "$ROOT_DIR/scripts/ops/lib.sh"
printf 'services: {}\n' >"$ROOT_DIR/compose.yaml"
printf 'POSTGRES_APP_PASSWORD=example\n' >"$ROOT_DIR/.env"

# 假的 docker：compose 的參數一行一個記下來；inspect（讀目前的更新時間）什麼都不回。
cat >"$TMP/bin/docker" <<EOF
#!/bin/bash
if [[ "\$1" == compose ]]; then printf '%s\n' "\$@" >"$TMP/args"; fi
exit 0
EOF
chmod +x "$TMP/bin/docker"

run_compose() {
  rm -f "$TMP/args"
  (
    export PATH="$TMP/bin:/usr/bin:/bin"
    unset COMPOSE_PROJECT_NAME PMTOOL_ENV_FILE KUMI_DEPLOYED_AT
    # shellcheck source=/dev/null
    source "$ROOT_DIR/scripts/ops/lib.sh"
    compose ps
  )
  cat "$TMP/args"
}

# 沒有覆寫檔：只讀 compose.yaml。
args="$(run_compose)"
assert_contains "$args" "$ROOT_DIR/compose.yaml" "沒有覆寫檔時讀 compose.yaml"
assert_not_contains "$args" "compose.override.yaml" "沒有覆寫檔時不帶覆寫檔"

# 有覆寫檔：compose.yaml 之後接著讀它（後讀的蓋過前面的）。
printf 'services: {}\n' >"$ROOT_DIR/compose.override.yaml"
args="$(run_compose)"
expected="$(printf -- '--file\n%s\n--file\n%s' "$ROOT_DIR/compose.yaml" "$ROOT_DIR/compose.override.yaml")"
assert_contains "$args" "$expected" "有覆寫檔時在 compose.yaml 之後讀它"

printf '通過 %d，失敗 %d\n' "$PASS" "$FAIL"
[[ "$FAIL" -eq 0 ]]
