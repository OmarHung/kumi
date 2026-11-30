#!/bin/bash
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
  image) [[ -e "$FAKE_DIR/images/$(key "${3:-}")" ]]; exit $? ;;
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
    --proto | --proto-redir | --max-redirs | --connect-timeout | --max-time | --max-filesize) shift 2 ;;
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
    if [[ -e "$FAKE_DIR/manifests/$ver.txt" ]]; then cat "$FAKE_DIR/manifests/$ver.txt" >"$out"; else code=404; fi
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
chmod +x "$TMP/bin/"*

# ---------------------------------------------------------------- 場景

rep() { local i out=""; for ((i = 0; i < $2; i++)); do out="${out}$1"; done; printf '%s' "$out"; }
TOKEN="kup_$(rep x 43)"
IMG_API="ghcr.io/example/kumi-api@sha256:$(rep a 64)"
IMG_BACKUP="ghcr.io/example/kumi-backup@sha256:$(rep b 64)"
IMG_WORKER="ghcr.io/example/kumi-ai-worker@sha256:$(rep c 64)"
IMG_EGRESS="ghcr.io/example/kumi-ai-egress@sha256:$(rep d 64)"

git_up() { git -C "$UP" -c user.name=example -c user.email=example@example.com "$@"; }

# 一個版本的內容：真的 lib.sh、updater.sh 與服務範本，加上假的 deploy-local.sh（記下被呼叫、依標記失敗、寫下「api 回報的版本」）。
write_version_tree() {
  local v="$1"
  mkdir -p "$UP/scripts/ops" "$UP/deploy/updater"
  cp "$REAL_OPS/lib.sh" "$REAL_OPS/updater.sh" "$UP/scripts/ops/"
  cp "$REAL_ROOT/deploy/updater/"* "$UP/deploy/updater/"
  cat >"$UP/scripts/ops/deploy-local.sh" <<EOF
#!/bin/bash
echo "deploy $v \$*" >>"\$FAKE_LOG"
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
  git clone -q "$ORIGIN" "$REPO" 2>/dev/null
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
    UPDATER_ALLOW_INSECURE UPDATER_OS UPDATER_RUN_ITERATIONS COMPOSE_PROFILES FAKE_UID 2>/dev/null || true
  export PATH="$TMP/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  export HOME="$CASE/home" TMPDIR="$CASE/tmp"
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

# ---------------------------------------------------------------- 測試：成功的流程

t_success_flow() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0 "future_key=ignored"
  updater upgrade 0.2.0
  assert_eq "$RC" 0 "升級成功的結束代碼"
  assert_eq "$(head_tag)" v0.2.0 "工作目錄換到新標籤"
  assert_eq "$(state_get runState)" succeeded "狀態是 succeeded"
  assert_eq "$(state_get runError)" "" "沒有錯誤代碼"
  assert_eq "$(state_get runFrom)" 0.1.0 "從哪一版"
  assert_eq "$(state_get runBackup)" 20260101-000000-pre-upgrade.dump "記下升級前的備份"
  assert_file "$FAKE_BACKUP_DIR/20260101-000000-pre-upgrade.dump" "備份檔真的做了"
  local c
  c="$(calls)"
  assert_contains "$c" "docker tag pm-tool-api pm-tool-api:kumi-rollback" "先把目前的 api 映像檔另標成 kumi-rollback"
  assert_contains "$c" "docker tag pm-tool-backup pm-tool-backup:kumi-rollback" "backup 也標 kumi-rollback"
  assert_contains "$c" "docker pull $IMG_API" "用 digest 拉 api"
  assert_contains "$c" "docker tag $IMG_API pm-tool-api" "把拉下來的標成 compose 用的名字"
  assert_contains "$c" "deploy 0.2.0 --no-build" "跑的是新版的 deploy-local.sh（--no-build）"
  assert_not_contains "$c" "deploy 0.1.0" "成功時不退回"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" "$IMG_API" "api 映像檔換成新的"
  local n_tag n_dep
  n_tag="$(grep -n 'docker tag pm-tool-api pm-tool-api:kumi-rollback' "$FAKE_LOG" | head -n 1 | cut -d: -f1)"
  n_dep="$(grep -n 'deploy 0.2.0' "$FAKE_LOG" | head -n 1 | cut -d: -f1)"
  if [[ -n "$n_tag" && -n "$n_dep" ]] && ((n_tag < n_dep)); then pass; else fail "標 rollback 在部署之前"; fi
  assert_no_file "$REPO/data/updater/lock" "做完放掉鎖"
  assert_contains "$(bodies)" "runState=running" "進行中的心跳"
  assert_contains "$(bodies)" "runState=succeeded" "最後回報 succeeded"
  assert_contains "$(bodies)" "installedVersion=0.2.0" "最後的心跳是新版"
}

t_numeric_version_order() {
  new_case 0.9.0 0.10.0; base_env
  write_manifest 0.10.0
  updater upgrade 0.10.0
  assert_eq "$(state_get runState)" succeeded "0.10.0 比 0.9.0 新（不是字串比較）"
}

t_ai_worker_profile() {
  new_case 0.1.0 0.2.0; base_env
  env_set "COMPOSE_PROFILES=ai-worker"
  write_manifest 0.2.0
  updater upgrade 0.2.0
  assert_eq "$(state_get runError)" manifest_invalid "用了 ai-worker 卻沒有 ai_worker／ai_egress"
  write_manifest 0.2.0 "ai_worker=$IMG_WORKER" "ai_egress=$IMG_EGRESS"
  : >"$FAKE_LOG"
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" succeeded "給齊就成功"
  assert_contains "$(calls)" "docker tag $IMG_WORKER pm-tool-ai-worker" "標 ai-worker"
  assert_contains "$(calls)" "docker tag $IMG_EGRESS pm-tool-ai-egress" "標 ai-egress"
}

# ---------------------------------------------------------------- 測試：被拒絕的各種情形（什麼都不能動）

expect_rejected() {
  # expect_rejected <錯誤代碼> <說明>
  assert_eq "$RC" 1 "$2：結束代碼 1"
  assert_eq "$(state_get runState)" rejected "$2：rejected"
  assert_eq "$(state_get runError)" "$1" "$2：錯誤代碼"
  assert_eq "$(head_tag)" v0.1.0 "$2：工作目錄沒動"
  assert_not_contains "$(calls)" "deploy " "$2：沒有部署"
}

t_manifest_checks() {
  new_case 0.1.0 0.2.0 0.3.0; base_env
  local good_commit bad
  good_commit="$(commit_of 0.2.0)"
  updater upgrade 0.2.0
  expect_rejected manifest_unavailable "說明檔下載不到"

  write_raw_manifest 0.2.0 "$(printf 'format=2\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$good_commit" "$IMG_API" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "format 不是 1"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$IMG_API" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "缺 commit"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=abc123\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$IMG_API" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "commit 太短"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=ghcr.io/example/kumi-api:latest\nbackup=%s\n' "$good_commit" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "映像檔不是 digest"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=ghcr.io/example/x@sha256:%s;touch pwned\nbackup=%s\n' "$good_commit" "$(rep a 64)" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "映像檔夾帶指令"
  assert_no_file "$REPO/pwned" "沒有執行說明檔裡的指令"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nformat=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$good_commit" "$IMG_API" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "重複的鍵"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\nnote=has space here\n' "$good_commit" "$IMG_API" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "有空白"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=01.0.0\napi=%s\nbackup=%s\n' "$good_commit" "$IMG_API" "$IMG_BACKUP")"
  updater upgrade 0.2.0; expect_rejected manifest_invalid "版本有前導 0"

  bad="$(rep x 5000)"
  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\nbig=%s\n' "$good_commit" "$IMG_API" "$IMG_BACKUP" "$bad")"
  updater upgrade 0.2.0; expect_rejected manifest_unavailable "超過 4 KiB 的說明檔"

  write_manifest 0.2.0
  sed 's/^version=.*/version=0.3.0/' "$FAKE_DIR/manifests/v0.2.0.txt" >"$FAKE_DIR/m.tmp" && mv "$FAKE_DIR/m.tmp" "$FAKE_DIR/manifests/v0.2.0.txt"
  updater upgrade 0.2.0; expect_rejected version_mismatch "說明檔的版本和要求的不同"

  write_manifest 0.2.0
  sed 's/^min_from=.*/min_from=0.1.5/' "$FAKE_DIR/manifests/v0.2.0.txt" >"$FAKE_DIR/m.tmp" && mv "$FAKE_DIR/m.tmp" "$FAKE_DIR/manifests/v0.2.0.txt"
  updater upgrade 0.2.0; expect_rejected upgrade_path_unsupported "目前的版本比 min_from 舊"
}

t_not_newer() {
  new_case 0.2.0 0.1.0; base_env
  write_manifest 0.2.0; write_manifest 0.1.0
  updater upgrade 0.2.0
  assert_eq "$(state_get runError)" not_newer "同一版"
  updater upgrade 0.1.0
  assert_eq "$(state_get runError)" not_newer "舊的版本"
  assert_eq "$(head_tag)" v0.2.0 "沒動"
}

t_commit_mismatch() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  sed "s/^commit=.*/commit=$(rep 1 40)/" "$FAKE_DIR/manifests/v0.2.0.txt" >"$FAKE_DIR/m.tmp" && mv "$FAKE_DIR/m.tmp" "$FAKE_DIR/manifests/v0.2.0.txt"
  updater upgrade 0.2.0
  expect_rejected commit_mismatch "遠端的標籤提交和說明檔不同"
  assert_eq "$(git -C "$REPO" tag -l v0.2.0)" "" "不留下抓來的標籤"

  # 本機已經有同名但不同提交的標籤
  write_manifest 0.2.0
  git -C "$REPO" tag v0.2.0 "$(GIT_AUTHOR_NAME=example GIT_AUTHOR_EMAIL=example@example.com GIT_COMMITTER_NAME=example GIT_COMMITTER_EMAIL=example@example.com git -C "$REPO" commit-tree "HEAD^{tree}" -p HEAD -m other)"
  updater upgrade 0.2.0
  expect_rejected commit_mismatch "本機有同名但不同提交的標籤"
}

t_fetch_failed() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  git -C "$ORIGIN" tag -d v0.2.0 >/dev/null
  updater upgrade 0.2.0
  expect_rejected fetch_failed "遠端沒有那個標籤"
  assert_not_contains "$(calls)" "docker pull" "不拉映像檔"
}

t_backup_failed() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/backup_fail"
  updater upgrade 0.2.0
  expect_rejected backup_failed "備份失敗就什麼都不動"
  assert_not_contains "$(calls)" "docker pull" "沒有拉映像檔"
  assert_not_contains "$(calls)" "kumi-rollback" "沒有標映像檔"
}

t_pull_failed() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/pull_fail"
  updater upgrade 0.2.0
  expect_rejected pull_failed "映像檔拉不下來"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" old-api "映像檔沒換"
}

t_switch_failed() {
  new_case 0.1.0 0.2.0; base_env
  # v0.2.0 多一個檔案；安裝目錄裡有同名的未追蹤檔案，git checkout 會被擋下。
  printf 'new\n' >"$UP/conflict.txt"; git_up add -A; git_up commit -q -m extra; git_up tag -f -a v0.2.0 -m v0.2.0 >/dev/null
  git_up push -q -f "$ORIGIN" main --tags
  write_manifest 0.2.0
  printf 'mine\n' >"$REPO/conflict.txt"
  updater upgrade 0.2.0
  expect_rejected switch_failed "checkout 被未追蹤的檔案擋住"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" old-api "映像檔沒換"
  assert_eq "$(cat "$REPO/conflict.txt")" mine "使用者的檔案還在"
}

t_install_states() {
  new_case 0.1.0 0.2.0; base_env
  updater once
  assert_contains "$OUT" "installState=ready installedVersion=0.1.0" "乾淨、停在標籤上"
  assert_contains "$(bodies)" "protocol=1&installState=ready&installedVersion=0.1.0" "心跳的表單"
  assert_not_contains "$(bodies)" "runId" "沒有執行就不帶 run 欄位"

  printf 'x\n' >>"$REPO/VERSION"
  updater once
  assert_contains "$OUT" "installState=dirty" "追蹤的檔案有修改"
  : >"$FAKE_LOG"; write_manifest 0.2.0
  updater upgrade 0.2.0
  assert_eq "$(state_get runError)" install_not_ready "dirty 時拒絕升級"
  assert_eq "$(state_get runState)" rejected "dirty 時是 rejected"
  git -C "$REPO" checkout -q -- VERSION 2>/dev/null || git -C "$REPO" restore VERSION

  printf 'untracked\n' >"$REPO/junk.txt"
  updater once
  assert_contains "$OUT" "installState=ready" "未追蹤的檔案不算 dirty"
  rm -f "$REPO/junk.txt"

  git -C "$REPO" -c user.name=example -c user.email=example@example.com commit -q --allow-empty -m untagged
  updater once
  assert_contains "$OUT" "installState=not_release" "不在標籤上"

  # 不是 git 目錄，與在別的 repo 底下的子資料夾
  local plain="$CASE/plain"
  mkdir -p "$plain/scripts/ops" && cp "$REAL_OPS/lib.sh" "$REAL_OPS/updater.sh" "$plain/scripts/ops/" && cp "$REPO/.env" "$plain/.env"
  OUT="$(cd "$plain" && "$BASH" "$plain/scripts/ops/updater.sh" once 2>&1)"
  assert_contains "$OUT" "installState=not_git" "不是 git 目錄"
  local outer="$CASE/outer"
  mkdir -p "$outer/inner/scripts/ops" && git init -q "$outer" && cp "$REAL_OPS/lib.sh" "$REAL_OPS/updater.sh" "$outer/inner/scripts/ops/" && cp "$REPO/.env" "$outer/inner/.env"
  OUT="$(cd "$outer/inner" && "$BASH" "$outer/inner/scripts/ops/updater.sh" once 2>&1)"
  assert_contains "$OUT" "installState=not_git" "在別的 repo 底下的子資料夾"
}

# ---------------------------------------------------------------- 測試：退回

t_deploy_failed_rolls_back() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"
  updater upgrade 0.2.0
  assert_eq "$RC" 1 "失敗的結束代碼"
  assert_eq "$(state_get runState)" rolled_back "已退回"
  assert_eq "$(state_get runError)" deploy_failed "錯誤代碼"
  assert_eq "$(head_tag)" v0.1.0 "工作目錄退回原本的標籤"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" old-api "api 映像檔換回原本的"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-backup")" old-backup "backup 映像檔換回原本的"
  assert_contains "$(calls)" "deploy 0.1.0 --no-build" "用舊版的 deploy-local.sh 再部署一次"
  assert_not_contains "$(calls)" "restore" "不自動還原資料"
  assert_eq "$(cat "$FAKE_DIR/server_version")" 0.1.0 "api 回報舊版"
  assert_contains "$OUT" "20260101-000000-pre-upgrade.dump" "訊息帶升級前的備份"
}

t_verify_failed_rolls_back() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_wrongversion_0.2.0"
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" rolled_back "版本不對也退回"
  assert_eq "$(state_get runError)" verify_failed "錯誤代碼"
  assert_eq "$(head_tag)" v0.1.0 "退回標籤"
}

t_rollback_failed() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"; : >"$FAKE_DIR/deploy_fail_0.1.0"
  updater upgrade 0.2.0
  assert_eq "$RC" 1 "結束代碼"
  assert_eq "$(state_get runState)" failed "退回也失敗是 failed"
  assert_eq "$(state_get runError)" rollback_failed "rollback_failed"
  assert_contains "$OUT" "要人處理" "請人處理"
}

# ---------------------------------------------------------------- 測試：中斷、鎖、run 迴圈

t_interrupted() {
  new_case 0.1.0 0.2.0; base_env
  mkdir -p "$REPO/data/updater"
  printf 'runId=11111111-2222-3333-4444-555555555555\nrunFrom=0.1.0\nrunTo=0.2.0\nrunState=running\nrunStep=deploy\nrunError=\nrunStartedAt=1700000000\nrunFinishedAt=\nrunBackup=x.dump\n' >"$REPO/data/updater/state"
  UPDATER_RUN_ITERATIONS=1 updater run
  assert_eq "$(state_get runState)" failed "上一次還是 running → failed"
  assert_eq "$(state_get runError)" interrupted "interrupted"
  assert_contains "$(bodies)" "runError=interrupted" "心跳回報"
  assert_not_contains "$(calls)" "deploy " "不自動退回"
  assert_not_contains "$(calls)" "checkout" "不動 git"

  # 有別的程序拿著鎖時，不能當成中斷
  printf 'runId=11111111-2222-3333-4444-555555555555\nrunFrom=0.1.0\nrunTo=0.2.0\nrunState=running\nrunStep=deploy\nrunError=\nrunStartedAt=1700000000\nrunFinishedAt=\nrunBackup=\n' >"$REPO/data/updater/state"
  sleep 30 & local holder=$!
  mkdir -p "$REPO/data/updater/lock" && printf '%s' "$holder" >"$REPO/data/updater/lock/pid"
  UPDATER_RUN_ITERATIONS=1 updater run
  kill "$holder" 2>/dev/null
  assert_eq "$(state_get runState)" running "別的程序正在跑就不動"
}

t_lock() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  sleep 30 & local holder=$!
  mkdir -p "$REPO/data/updater/lock" && printf '%s' "$holder" >"$REPO/data/updater/lock/pid"
  updater upgrade 0.2.0
  assert_eq "$RC" 1 "鎖被拿走：結束代碼 1"
  assert_contains "$OUT" "另一個升級或部署正在跑" "說明"
  assert_contains "$(bodies)" "runError=busy" "用心跳回報 busy"
  assert_contains "$(bodies)" "runState=rejected" "busy 是 rejected"
  assert_eq "$(head_tag)" v0.1.0 "沒動"
  assert_file "$REPO/data/updater/lock" "別人的鎖不能被拿走"
  kill "$holder" 2>/dev/null

  # 拿鎖的程序已經不在了：接手
  sleep 0.1 & local dead=$!; wait "$dead" 2>/dev/null
  printf '%s' "$dead" >"$REPO/data/updater/lock/pid"
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" succeeded "過期的鎖被接手"
}

t_run_loop_picks_up_request() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  local guid=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee
  printf 'serverVersion=0.1.0\naction=upgrade\nrequest=%s\nversion=0.2.0\n' "$guid" >"$FAKE_DIR/heartbeat_once_response"
  UPDATER_RUN_ITERATIONS=5 updater run
  assert_eq "$RC" 0 "做完一次就結束程序（交給服務管理員重啟）"
  assert_eq "$(state_get runId)" "$guid" "用 api 發的 requestId 當執行編號"
  assert_eq "$(state_get runState)" succeeded "升級成功"
  assert_contains "$(bodies)" "runId=$guid" "心跳帶這個編號"
}

t_heartbeat_while_deploying() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  printf '3' >"$FAKE_DIR/deploy_sleep_0.2.0"
  updater upgrade 0.2.0
  assert_contains "$(bodies)" "runStep=deploy" "部署中背景的心跳回報目前的步驟"
  assert_contains "$(bodies)" "installState=ready&installedVersion=0.1.0&runId" "升級進行中照開始時的樣子報安裝狀態"
}

# ---------------------------------------------------------------- 測試：心跳的回應（含惡意的）

t_heartbeat_parsing() {
  new_case 0.1.0 0.2.0; base_env
  local guid=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee
  printf 'serverVersion=0.1.0\naction=upgrade\nrequest=%s\nversion=0.2.0\nfuture=whatever\n' "$guid" >"$FAKE_DIR/heartbeat_response"
  updater once
  assert_eq "$RC" 0 "正常的回應"
  assert_contains "$OUT" "action=upgrade" "action"
  assert_contains "$OUT" "request=$guid" "request"
  assert_contains "$OUT" "version=0.2.0" "version"

  local bad
  for bad in \
    "$(printf 'serverVersion=0.1.0\naction=upgrade\nrequest=$(touch pwned)\nversion=0.2.0\n')" \
    "$(printf 'serverVersion=0.1.0\naction=upgrade\nrequest=%s\nversion=0.2.0;touch pwned\n' "$guid")" \
    "$(printf 'serverVersion=0.1.0\naction=upgrade\nrequest=%s\nversion=01.2.0\n' "$guid")" \
    "$(printf 'serverVersion=0.1.0\naction=upgrade\nrequest=%s\n' "$guid")" \
    "$(printf 'serverVersion=0.1.0\naction=reboot\n')" \
    "$(printf 'serverVersion=0.1.0\nserverVersion=0.1.0\naction=none\n')" \
    "$(printf 'serverVersion=latest\naction=none\n')" \
    "$(printf 'action=none\n')" \
    "$(printf 'serverVersion=0.1.0\naction=upgrade\nrequest=%s\nversion=9999999999.0.0\n' "$guid")" \
    "$(printf 'serverVersion=0.1.0\naction=none\n%s\n' "$(rep x 5000)")"; do
    printf '%s\n' "$bad" >"$FAKE_DIR/heartbeat_response"
    updater once
    assert_eq "$RC" 1 "惡意或殘缺的回應被拒絕"
    assert_not_contains "$OUT" "action=upgrade" "不採用壞回應的 action"
  done
  assert_no_file "$REPO/pwned" "沒有執行回應裡的指令"
  assert_no_file "$REPO/touch" "沒有執行回應裡的指令（2）"

  printf 'serverVersion=0.1.0\naction=none\n' >"$FAKE_DIR/heartbeat_response"
  printf '401' >"$FAKE_DIR/heartbeat_code"
  updater once
  assert_eq "$RC" 1 "401 當失敗"
  printf '404' >"$FAKE_DIR/heartbeat_code"
  updater once
  assert_eq "$RC" 1 "404（api 沒設定）當失敗"
}

t_invalid_request_not_acted_on() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  printf 'serverVersion=0.1.0\naction=upgrade\nrequest=not-a-guid\nversion=0.2.0\n' >"$FAKE_DIR/heartbeat_response"
  UPDATER_RUN_ITERATIONS=2 updater run
  assert_eq "$(head_tag)" v0.1.0 "壞的要求不執行"
  assert_not_contains "$(calls)" "docker pull" "沒拉任何東西"
}

# ---------------------------------------------------------------- 測試：權杖與連線的安全

t_token_never_on_command_line() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  updater upgrade 0.2.0
  assert_not_contains "$(calls)" "kup_" "假的 docker／curl／git 的指令列都沒有權杖"
  assert_not_contains "$(calls)" "Bearer" "指令列沒有 Authorization"
  assert_not_contains "$OUT" "kup_" "輸出沒有權杖"
  assert_not_contains "$(cat "$REPO/data/updater/updater.log")" "kup_" "記錄沒有權杖"
  local f found=0
  for f in "$FAKE_DIR"/curl_stdin.*; do
    grep -q "Authorization: Bearer $TOKEN" "$f" && found=1
  done
  assert_eq "$found" 1 "權杖經標準輸入（--config -）交給 curl"
  assert_contains "$(calls)" "curl --config -" "用 --config -"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--proto =https" "說明檔只收 https"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--max-filesize" "有大小上限"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--max-time" "有逾時"
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | head -n 1)" "--max-time" "心跳有逾時"
}

t_insecure_urls() {
  new_case 0.1.0 0.2.0; base_env
  UPDATER_API_URL=http://example.com:8080 updater once
  assert_eq "$RC" 1 "http 連到非本機被拒"
  assert_contains "$OUT" "UPDATER_API_URL" "說明"
  UPDATER_API_URL=http://example.com:8080 UPDATER_ALLOW_INSECURE=1 updater once
  assert_eq "$RC" 0 "UPDATER_ALLOW_INSECURE=1 才放行"
  UPDATER_API_URL=https://example.com updater once
  assert_eq "$RC" 0 "https 照常"
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | tail -n 1)" "--proto =https" "https 的網址只收 https"
  updater once
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | head -n 1)" "--proto =http " "本機的 http 照常（只收 http）"
  UPDATER_RELEASE_BASE_URL=http://example.com/dl updater upgrade 0.2.0
  assert_eq "$RC" 1 "說明檔的網址不能是 http"
  UPDATER_GIT_REMOTE='-evil' updater once
  assert_eq "$RC" 1 "git 遠端名稱不能以 - 開頭"
  UPDATER_API_URL='http://127.0.0.1:8080/x;y' updater once
  assert_eq "$RC" 1 "網址有多餘的東西"
  env_set "UPDATER_TOKEN=kup_short"
  updater once
  assert_eq "$RC" 1 "權杖格式不對"
}

# ---------------------------------------------------------------- 測試：安裝與服務

t_install_macos() {
  new_case 0.1.0 0.2.0; base_env
  export UPDATER_OS=Darwin
  local perm_before perm_after token_before
  sed -i.bak '/^UPDATER_TOKEN=/d' "$REPO/.env"; rm -f "$REPO/.env.bak"
  printf 'NOEOL=1' >>"$REPO/.env"
  chmod 600 "$REPO/.env"
  perm_before="$(ls -l "$REPO/.env" | cut -c1-10)"
  updater install
  assert_eq "$RC" 0 "install 成功"
  perm_after="$(ls -l "$REPO/.env" | cut -c1-10)"
  assert_eq "$perm_after" "$perm_before" ".env 的權限不變"
  assert_eq "$(grep -c '^UPDATER_TOKEN=kup_[A-Za-z0-9_-]\{43\}$' "$REPO/.env")" 1 "產生了格式正確的權杖，一行"
  assert_contains "$(cat "$REPO/.env")" "NOEOL=1
UPDATER_TOKEN=" "原本沒有換行的最後一行沒被黏住"
  assert_not_contains "$OUT" "kup_" "install 不印出權杖"
  local plist="$CASE/LaunchAgents/kumi.updater.pm-tool.plist"
  assert_file "$plist" "plist 裝在 LaunchAgents"
  assert_contains "$(cat "$plist")" "$REPO/scripts/ops/updater.sh" "plist 指到這個安裝目錄的腳本（路徑有空白也行）"
  assert_not_contains "$(cat "$plist")" "kup_" "plist 沒有權杖"
  assert_eq "$(grep -c "@[A-Z_]*@" "$plist")" 0 "範本的佔位都換掉了"
  if command -v plutil >/dev/null 2>&1; then
    plutil -lint "$plist" >/dev/null 2>&1 && pass || fail "plist 格式有效"
  fi
  assert_contains "$(cat "$plist")" "<key>KeepAlive</key>" "KeepAlive"
  assert_contains "$(calls)" "launchctl bootstrap gui/$(id -u) $plist" "launchctl bootstrap"
  token_before="$(grep '^UPDATER_TOKEN=' "$REPO/.env")"
  updater install
  assert_eq "$(grep '^UPDATER_TOKEN=' "$REPO/.env")" "$token_before" "再裝一次不換權杖"
  assert_eq "$(grep -c '^UPDATER_TOKEN=' "$REPO/.env")" 1 "沒有重複的行"

  # 空的 UPDATER_TOKEN= 那一行：就地填上
  sed -i.bak 's/^UPDATER_TOKEN=.*/UPDATER_TOKEN=/' "$REPO/.env"; rm -f "$REPO/.env.bak"
  updater install
  assert_eq "$(grep -c '^UPDATER_TOKEN=kup_' "$REPO/.env")" 1 "空的那一行被填上"
  assert_eq "$(ls -l "$REPO/.env" | cut -c1-10)" "$perm_before" "填空時權限也不變"

  : >"$FAKE_LOG"
  updater uninstall
  assert_no_file "$plist" "uninstall 移除 plist"
  assert_contains "$(calls)" "launchctl bootout" "launchctl bootout"
  assert_contains "$OUT" "UPDATER_TOKEN 沒有動" "權杖留著"
}

t_install_linux() {
  new_case 0.1.0 0.2.0; base_env
  export UPDATER_OS=Linux
  sed -i.bak '/^UPDATER_TOKEN=/d' "$REPO/.env"; rm -f "$REPO/.env.bak"
  FAKE_UID=1000 updater install
  assert_eq "$RC" 0 "非 root 的 install 成功"
  assert_contains "$OUT" "sudo cp" "不是 root：印出要用 sudo 做的步驟"
  assert_contains "$OUT" "sudo systemctl enable --now kumi-updater-pm-tool.service" "印出 enable 指令"
  assert_no_file "$CASE/systemd/kumi-updater-pm-tool.service" "不是 root 不寫 /etc"
  assert_not_contains "$(calls)" "systemctl" "不是 root 不呼叫 systemctl"
  local gen="$REPO/data/updater/kumi-updater-pm-tool.service"
  assert_file "$gen" "產生的 unit 在 data/updater/"
  assert_contains "$(cat "$gen")" "User=$(/usr/bin/id -un)" "以安裝目錄擁有者的帳號執行"
  assert_contains "$(cat "$gen")" "Restart=always" "Restart=always"
  assert_contains "$(cat "$gen")" "ExecStart=/bin/bash \"$REPO/scripts/ops/updater.sh\" run" "路徑有空白要加引號"
  assert_not_contains "$(cat "$gen")" "kup_" "unit 沒有權杖"
  assert_eq "$(grep -c "@[A-Z_]*@" "$gen")" 0 "佔位都換掉了"

  FAKE_UID=0 updater install
  assert_file "$CASE/systemd/kumi-updater-pm-tool.service" "root：複製到 systemd 資料夾"
  assert_contains "$(calls)" "systemctl enable --now kumi-updater-pm-tool.service" "root：enable --now"
}

t_install_rejects_odd_paths() {
  new_case 0.1.0 0.2.0; base_env
  COMPOSE_PROJECT_NAME='Bad Name' updater install
  assert_eq "$RC" 1 "專案名稱有空白不能放進服務名稱"
}

t_status() {
  new_case 0.1.0 0.2.0; base_env
  export UPDATER_OS=Darwin
  updater status
  assert_eq "$RC" 0 "status 成功"
  assert_contains "$OUT" "已設定權杖" "有設定"
  assert_not_contains "$OUT" "kup_" "不印權杖"
  assert_contains "$OUT" "安裝的版本：0.1.0" "版本"
  assert_contains "$OUT" "安裝目錄：ready" "安裝目錄"
  assert_contains "$OUT" "服務：missing" "服務沒裝"
  assert_contains "$OUT" "上一次執行：（沒有）" "沒有執行過"
  updater status --problems
  assert_contains "$OUT" "服務沒有在跑" "設了權杖卻沒服務是問題"
  : >"$FAKE_DIR/launchctl_loaded"
  updater status --problems
  assert_eq "$OUT" "" "服務在跑就沒問題"
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"; : >"$FAKE_DIR/deploy_fail_0.1.0"
  updater upgrade 0.2.0
  updater status
  assert_contains "$OUT" "failed（rollback_failed）" "上一次的執行"
  updater status --problems
  assert_contains "$OUT" "上一次升級失敗（rollback_failed）" "失敗是問題"
  assert_contains "$OUT" "20260101-000000-pre-upgrade.dump" "帶備份檔名"

  # 狀態檔被改壞：當作沒有執行，不能把亂值帶進心跳
  printf 'runId=oops\nrunFrom=1.0.0\nrunState=exploded\nrunError=BAD ERROR\n' >"$REPO/data/updater/state"
  updater once
  assert_not_contains "$(bodies | tail -n 1)" "runId" "壞的狀態檔不進心跳"
}

t_prefetch() {
  new_case 0.1.0 0.2.0; base_env
  git -C "$UP" tag -d v0.1.0 >/dev/null
  # v0.1.0 的說明檔：commit 要是目前 HEAD 的
  printf 'format=1\nversion=0.1.0\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$(git -C "$REPO" rev-parse HEAD)" "$IMG_API" "$IMG_BACKUP" >"$FAKE_DIR/manifests/v0.1.0.txt"
  updater prefetch
  assert_eq "$RC" 0 "prefetch 成功"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" "$IMG_API" "標成 compose 用的名字"
  assert_contains "$OUT" "deploy-local.sh --no-build" "印出下一步"
  printf 'format=1\nversion=0.1.0\ncommit=%s\nmin_from=0.1.0\napi=%s\nbackup=%s\n' "$(rep 2 40)" "$IMG_API" "$IMG_BACKUP" >"$FAKE_DIR/manifests/v0.1.0.txt"
  printf '%s' old-api >"$FAKE_DIR/images/pm-tool-api"
  updater prefetch
  assert_eq "$RC" 1 "提交不同就不拉"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" old-api "映像檔沒動"
}

t_log_rotation() {
  new_case 0.1.0 0.2.0; base_env
  mkdir -p "$REPO/data/updater"
  head -c 1100000 /dev/zero | tr '\0' 'x' >"$REPO/data/updater/updater.log"
  UPDATER_RUN_ITERATIONS=1 updater run
  assert_file "$REPO/data/updater/updater.log.1" "超過 1 MiB 換檔"
}

t_usage() {
  new_case 0.1.0 0.2.0; base_env
  updater bogus
  assert_eq "$RC" 1 "不認得的子指令"
  updater upgrade 1.2
  assert_eq "$RC" 1 "版本格式不對"
  updater upgrade '0.2.0;touch pwned'
  assert_eq "$RC" 1 "版本夾帶指令"
  assert_no_file "$REPO/pwned" "沒執行"
}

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
