#!/bin/bash
# 場景的變數（IMG_*、RC、OUT）由 updater-cases/ 底下的測試使用，shellcheck 看單一檔案會誤報。
# shellcheck disable=SC2034
# scripts/ops/updater.sh 的測試。不需要 Docker、網路或任何套件：
# PATH 上放假的 docker、curl、launchctl、systemctl、id（記下被怎麼呼叫），git 是真的（暫存的本機 repo 與本機的 bare repo 當遠端）。
# 用法：bash scripts/ops/tests/updater-test.sh
# 會用每一個找得到的 bash 各跑一次（macOS 內建的 /bin/bash 是 3.2，launchd 跑的就是它；有 Homebrew 的 bash 就再跑一次）。
# 不碰 8080、不碰使用者的 ~/Library/LaunchAgents、不改 repo 的 .env：全部在暫存資料夾裡。
set -uo pipefail

REAL_OPS="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
REAL_ROOT="$(cd "$REAL_OPS/../.." && pwd -P)"
SELF="${BASH_SOURCE[0]}"

if [[ -z "${UPDATER_TEST_INNER:-}" ]]; then
  # 外層：找出所有不同的 bash，各跑一次內層。
  seen="" status=0
  for candidate in /bin/bash /opt/homebrew/bin/bash /usr/local/bin/bash "$(command -v bash)"; do
    [[ -x "$candidate" ]] || continue
    real="$(cd "$(dirname "$candidate")" && pwd -P)/$(basename "$candidate")"
    version="$("$candidate" -c 'echo "$BASH_VERSION"')"
    case "$seen" in *"|$version|"*) continue ;; esac
    seen="${seen}|${version}|"
    printf '\n===== bash %s（%s） =====\n' "$version" "$real"
    UPDATER_TEST_INNER=1 "$candidate" "$SELF" || status=1
  done
  exit "$status"
fi

SCRATCH_PARENT="${UPDATER_TEST_TMP:-${TMPDIR:-/tmp}}"
TMP="$(mktemp -d "${SCRATCH_PARENT%/}/updater-test.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/bin"

PASS=0
FAIL=0
CASE_N=0
CURRENT_TEST=""

# ---------------------------------------------------------------- 斷言

pass() { PASS=$((PASS + 1)); }
fail() {
  FAIL=$((FAIL + 1))
  printf '  失敗：[%s] %s\n' "$CURRENT_TEST" "$1"
  [[ -z "${2:-}" ]] || printf '    %s\n' "$2"
  if [[ -n "${OUT:-}" ]]; then printf '    --- 最後一次的輸出 ---\n'; printf '%s\n' "$OUT" | tail -n 15 | sed 's/^/    /'; fi
  if [[ -n "${UPDATER_TEST_VERBOSE:-}" && -f "${REPO:-/nonexistent}/data/updater/updater.log" ]]; then
    printf '    --- updater.log ---\n'; tail -n 15 "$REPO/data/updater/updater.log" | sed 's/^/    /'
    printf '    --- 假指令的呼叫 ---\n'; tail -n 15 "$FAKE_LOG" | sed 's/^/    /'
  fi
}
assert_eq() { if [[ "$1" == "$2" ]]; then pass; else fail "$3" "實際「$1」，預期「$2」"; fi; }
assert_contains() { case "$1" in *"$2"*) pass ;; *) fail "$3" "找不到「$2」" ;; esac; }
assert_not_contains() { case "$1" in *"$2"*) fail "$3" "不該出現「$2」" ;; *) pass ;; esac; }
assert_file() { if [[ -e "$1" ]]; then pass; else fail "$2" "不存在：$1"; fi; }
assert_no_file() { if [[ ! -e "$1" ]]; then pass; else fail "$2" "不該存在：$1"; fi; }

# ---------------------------------------------------------------- 假的外部指令

cat >"$TMP/bin/docker" <<'EOF'
#!/bin/bash
echo "docker $*" >>"$FAKE_LOG"
key() { printf '%s' "$1" | tr '/:@' '___'; }
case "${1:-}" in
  info | volume | run) exit 0 ;;
  image)
    # docker image inspect [--format X] <名稱>：--format 時印 revision 標籤（labels/<名稱> 優先，其次 default_revision）。
    shift 2; fmt=0; name=""
    while (($#)); do
      case "$1" in --format) fmt=1; shift 2 ;; *) name="$1"; shift ;; esac
    done
    [[ -e "$FAKE_DIR/images/$(key "$name")" ]] || exit 1
    if ((fmt == 1)); then
      if [[ -e "$FAKE_DIR/labels/$(key "$name")" ]]; then cat "$FAKE_DIR/labels/$(key "$name")"
      elif [[ -e "$FAKE_DIR/default_revision" ]]; then cat "$FAKE_DIR/default_revision"; fi
      echo
    fi
    exit 0
    ;;
  tag)
    [[ -e "$FAKE_DIR/images/$(key "$2")" ]] || exit 1
    cp "$FAKE_DIR/images/$(key "$2")" "$FAKE_DIR/images/$(key "$3")"
    exit 0
    ;;
  pull)
    [[ ! -e "$FAKE_DIR/pull_fail" ]] || exit 1
    printf '%s' "$2" >"$FAKE_DIR/images/$(key "$2")"
    exit 0
    ;;
  compose)
    all=" $* "
    case "$all" in
      *" ps --status running --services"*) echo db; exit 0 ;;
      *" backup --once "*)
        [[ ! -e "$FAKE_DIR/backup_fail" ]] || exit 1
        label=""; prev=""
        for a in "$@"; do [[ "$prev" == --once ]] && label="$a"; prev="$a"; done
        name="20260101-000000-${label}.dump"
        : >"$FAKE_BACKUP_DIR/$name"
        echo "$name"
        exit 0
        ;;
    esac
    exit 0
    ;;
esac
exit 0
EOF

cat >"$TMP/bin/curl" <<'EOF'
#!/bin/bash
echo "curl $*" >>"$FAKE_LOG"
out="" wfmt="" body="" url="" fail_flag=0 cfg=0
while (($#)); do
  case "$1" in
    --config) cfg=1; shift 2 ;;
    -o) out="$2"; shift 2 ;;
    -w) wfmt="$2"; shift 2 ;;
    --data-raw) body="$2"; shift 2 ;;
    --proto | --proto-redir | --max-redirs | --connect-timeout | --max-time | --max-filesize | --noproxy) shift 2 ;;
    -*f*) fail_flag=1; shift ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
((cfg == 0)) || cat >"$FAKE_DIR/curl_stdin.$$.$RANDOM"
code=200
case "$url" in
  */v1/updater/heartbeat)
    printf '%s\n' "$body" >>"$FAKE_DIR/heartbeat_bodies"
    [[ ! -e "$FAKE_DIR/heartbeat_code" ]] || code="$(cat "$FAKE_DIR/heartbeat_code")"
    if [[ -e "$FAKE_DIR/heartbeat_once_response" ]]; then
      cat "$FAKE_DIR/heartbeat_once_response" >"$out"; rm -f "$FAKE_DIR/heartbeat_once_response"
    elif [[ -e "$FAKE_DIR/heartbeat_response" ]]; then
      cat "$FAKE_DIR/heartbeat_response" >"$out"
    else
      printf 'serverVersion=%s\naction=none\n' "$(cat "$FAKE_DIR/server_version")" >"$out"
    fi
    ;;
  */kumi-release.txt)
    ver="${url%/kumi-release.txt}"; ver="${ver##*/}"
    if [[ -e "$FAKE_DIR/manifests/$ver.txt" ]]; then
      cat "$FAKE_DIR/manifests/$ver.txt" >"$out"
      # 假 docker 回報的映像檔 revision 標籤：和剛下載的說明檔的提交一樣（真的映像檔是從那個提交建的）。
      grep -E '^commit=' "$FAKE_DIR/manifests/$ver.txt" | head -n 1 | sed 's/^commit=//' >"$FAKE_DIR/default_revision"
    else code=404; fi
    ;;
  *) exit 6 ;;
esac
[[ -z "$wfmt" ]] || printf '%s' "$code"
if ((fail_flag == 1 && code >= 400)); then exit 22; fi
exit 0
EOF

cat >"$TMP/bin/launchctl" <<'EOF'
#!/bin/bash
echo "launchctl $*" >>"$FAKE_LOG"
if [[ "${1:-}" == list ]]; then [[ -e "$FAKE_DIR/launchctl_loaded" ]]; exit $?; fi
exit 0
EOF

cat >"$TMP/bin/systemctl" <<'EOF'
#!/bin/bash
echo "systemctl $*" >>"$FAKE_LOG"
if [[ "${1:-}" == is-active ]]; then [[ -e "$FAKE_DIR/systemctl_active" ]]; exit $?; fi
exit 0
EOF

cat >"$TMP/bin/id" <<'EOF'
#!/bin/bash
if [[ -n "${FAKE_UID:-}" && "${1:-}" == -u ]]; then echo "$FAKE_UID"; exit 0; fi
exec /usr/bin/id "$@"
EOF
cat >"$TMP/bin/chown" <<'EOF'
#!/bin/bash
echo "chown $*" >>"$FAKE_LOG"
exit 0
EOF

# git 包一層：記下被怎麼呼叫（和 GIT_TERMINAL_PROMPT），再交給真的 git。
cat >"$TMP/bin/git" <<EOF
#!/bin/bash
echo "git \$* (GIT_TERMINAL_PROMPT=\${GIT_TERMINAL_PROMPT-unset})" >>"\$FAKE_LOG"
exec "$(command -v git)" "\$@"
EOF
chmod +x "$TMP/bin/"*

# ---------------------------------------------------------------- 場景

rep() { local i out=""; for ((i = 0; i < $2; i++)); do out="${out}$1"; done; printf '%s' "$out"; }
TOKEN="kup_$(rep x 43)"
IMG_API="ghcr.io/example/kumi-api@sha256:$(rep a 64)"
IMG_BACKUP="ghcr.io/example/kumi-backup@sha256:$(rep b 64)"
IMG_WORKER="ghcr.io/example/kumi-ai-worker@sha256:$(rep c 64)"
IMG_EGRESS="ghcr.io/example/kumi-ai-egress@sha256:$(rep d 64)"

git_up() { git -C "$UP" -c user.name=example -c user.email=example@example.com "$@"; }

# 把真的 lib.sh、updater.sh 與 updater/ 複製到某個 scripts/ops 資料夾。
copy_updater_files() {
  cp "$REAL_OPS/lib.sh" "$REAL_OPS/updater.sh" "$1/"
  cp -R "$REAL_OPS/updater" "$1/"
}

# 一個版本的內容：真的 lib.sh、updater.sh 與服務範本，加上假的 deploy-local.sh（記下被呼叫、依標記失敗、寫下「api 回報的版本」）。
write_version_tree() {
  local v="$1"
  mkdir -p "$UP/scripts/ops" "$UP/deploy/updater"
  copy_updater_files "$UP/scripts/ops"
  cp "$REAL_OPS/status.sh" "$REAL_OPS/restore.sh" "$UP/scripts/ops/"
  cp "$REAL_OPS/deploy-local.sh" "$UP/scripts/ops/deploy-local-real.sh"
  cp "$REAL_ROOT/deploy/updater/"* "$UP/deploy/updater/"
  cat >"$UP/scripts/ops/deploy-local.sh" <<EOF
#!/bin/bash
echo "deploy $v \$* lockheld=\${KUMI_OPS_LOCK_HELD-none} lc=\${LC_ALL-unset}" >>"\$FAKE_LOG"
[[ ! -e "\$FAKE_DIR/deploy_deltag_$v" ]] || git -C "\$(cd "\$(dirname "\$0")/../.." && pwd)" tag -d "\$(cat "\$FAKE_DIR/deploy_deltag_$v")" >/dev/null
[[ ! -e "\$FAKE_DIR/deploy_sleep_$v" ]] || sleep "\$(cat "\$FAKE_DIR/deploy_sleep_$v")"
[[ ! -e "\$FAKE_DIR/deploy_fail_$v" ]] || { echo "遷移失敗（假的）"; exit 1; }
if [[ -e "\$FAKE_DIR/deploy_wrongversion_$v" ]]; then echo 0.0.9 >"\$FAKE_DIR/server_version"; else echo $v >"\$FAKE_DIR/server_version"; fi
exit 0
EOF
  printf 'x-postgres-image: &postgres-image postgres:18@sha256:%s\n' "$(rep e 64)" >"$UP/compose.yaml"
  printf '.env\ndata/\nbackups/\n' >"$UP/.gitignore"
  printf '%s\n' "$v" >"$UP/VERSION"
}

# new_case <安裝的版本> [之後的版本…]：遠端、上游、安裝目錄（名稱有空白）、環境檔、假的映像檔，全部重做。
new_case() {
  local v
  CASE_N=$((CASE_N + 1))
  CASE="$TMP/c$CASE_N"
  FAKE_DIR="$CASE/fake"
  FAKE_LOG="$FAKE_DIR/calls.log"
  FAKE_BACKUP_DIR="$CASE/backups"
  ORIGIN="$CASE/origin.git"
  UP="$CASE/up"
  REPO="$CASE/inst dir"
  mkdir -p "$FAKE_DIR/images" "$FAKE_DIR/manifests" "$FAKE_BACKUP_DIR" "$CASE/att" "$CASE/tmp" "$CASE/home" "$CASE/LaunchAgents" "$CASE/systemd"
  : >"$FAKE_LOG"
  git init -q --bare "$ORIGIN"
  git init -q "$UP"
  git -C "$UP" checkout -q -b main
  for v in "$@"; do
    write_version_tree "$v"
    git_up add -A
    git_up commit -q -m "release $v"
    git_up tag -a "v$v" -m "v$v"
  done
  git_up push -q "$ORIGIN" main --tags
  # 失敗要說得出原因（以前 2>/dev/null 吞掉，失敗時只看到後面一串「找不到目錄」）。審查時同時跑多份，
  # 有兩份在同一個瞬間各有一次 clone 失敗、之後都正常（外部的暫時狀況，重現不了）：印出原因再重試一次。
  if ! git clone -q "$ORIGIN" "$REPO"; then
    printf '  場景 %s：git clone 失敗，重試一次\n' "$CASE_N" >&2
    ls -la "$CASE" "$ORIGIN" >&2
    df -k "$CASE" >&2
    rm -rf "$REPO"
    sleep 1
    git clone -q "$ORIGIN" "$REPO" || { printf '  場景 %s：git clone 再次失敗\n' "$CASE_N" >&2; return 1; }
  fi
  git -C "$REPO" checkout -q --detach "v$1"
  for v in "$@"; do [[ "$v" == "$1" ]] || git -C "$REPO" tag -d "v$v" >/dev/null; done
  REPO="$(cd "$REPO" && pwd -P)"
  printf 'POSTGRES_PASSWORD=pw\nPOSTGRES_APP_PASSWORD=abc123\nBACKUP_DIR=%s\nATTACHMENTS_DIR=%s\nUPDATER_TOKEN=%s\n' \
    "$FAKE_BACKUP_DIR" "$CASE/att" "$TOKEN" >"$REPO/.env"
  chmod 600 "$REPO/.env"
  printf '%s' "old-api" >"$FAKE_DIR/images/pm-tool-api"
  printf '%s' "old-backup" >"$FAKE_DIR/images/pm-tool-backup"
  printf '%s\n' "$1" >"$FAKE_DIR/server_version"
  export FAKE_DIR FAKE_LOG FAKE_BACKUP_DIR
  # 準備場景時（clone、checkout）也會經過假的 git：只留下測試本身造成的呼叫。
  : >"$FAKE_LOG"
}

commit_of() { git -C "$UP" rev-parse "v$1^{commit}"; }

# write_manifest <版本> [額外的行…]：說明檔放在假的 GitHub 上，commit 是上游那個標籤真的提交。
write_manifest() {
  local v="$1"
  shift
  {
    printf 'format=1\nversion=%s\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$v" "$(commit_of "$v")" "$IMG_API" "$IMG_BACKUP"
    local line
    for line in "$@"; do printf '%s\n' "$line"; done
  } >"$FAKE_DIR/manifests/v$v.txt"
}

# 用壞掉的內容取代說明檔。
write_raw_manifest() { printf '%s' "$2" >"$FAKE_DIR/manifests/v$1.txt"; }

base_env() {
  unset PMTOOL_ENV_FILE COMPOSE_PROJECT_NAME UPDATER_TOKEN UPDATER_API_URL UPDATER_RELEASE_BASE_URL UPDATER_GIT_REMOTE \
    UPDATER_ALLOW_INSECURE UPDATER_OS UPDATER_RUN_ITERATIONS UPDATER_IMAGE_PREFIX UPDATER_CONFIG_ERROR_SECONDS \
    COMPOSE_PROFILES FAKE_UID LC_ALL 2>/dev/null || true
  export PATH="$TMP/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  export HOME="$CASE/home" TMPDIR="$CASE/tmp"
  export UPDATER_IMAGE_PREFIX=ghcr.io/example/ UPDATER_CONFIG_ERROR_SECONDS=1
  export UPDATER_VERIFY_SECONDS=2 UPDATER_VERIFY_INTERVAL=1 UPDATER_HEARTBEAT_SECONDS=1 UPDATER_IDLE_SECONDS=1
  export UPDATER_LAUNCH_AGENTS_DIR="$CASE/LaunchAgents" UPDATER_SYSTEMD_DIR="$CASE/systemd"
  # 兩個 bash 版本之間不要互相影響：環境檔每次重寫。
}

OUT="" RC=0
# updater <參數…>：在安裝目錄用目前這個 bash 跑更新程式，輸出（含 stderr）放 OUT、結束代碼放 RC。
updater() {
  OUT="$(cd "$REPO" && "$BASH" "$REPO/scripts/ops/updater.sh" "$@" 2>&1)"
  RC=$?
}

state_get() { grep -E "^$1=" "$REPO/data/updater/state" 2>/dev/null | head -n 1 | sed "s/^$1=//"; }
head_tag() { git -C "$REPO" describe --exact-match --tags HEAD 2>/dev/null; }
calls() { cat "$FAKE_LOG"; }
bodies() { cat "$FAKE_DIR/heartbeat_bodies" 2>/dev/null; }
env_set() { printf '%s\n' "$1" >>"$REPO/.env"; }

# 測試案例按主題放在 updater-cases/，載入就定義好 t_ 開頭的函式。
for _cases in "$(dirname "${BASH_SOURCE[0]}")"/updater-cases/*.sh; do
  # shellcheck source=/dev/null
  . "$_cases"
done
unset _cases

# ---------------------------------------------------------------- 執行

echo "bash $BASH_VERSION"
for t in $(declare -F | awk '{ print $3 }' | grep '^t_'); do
  [[ -z "${UPDATER_TEST_ONLY:-}" || "$t" == *"$UPDATER_TEST_ONLY"* ]] || continue
  CURRENT_TEST="$t"
  OUT=""
  printf '%s\n' "- $t"
  "$t"
done

printf '\n通過 %s、失敗 %s\n' "$PASS" "$FAIL"
((FAIL == 0))
