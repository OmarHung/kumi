# shellcheck shell=bash
# 升級的流程：成功、說明檔檢查、各種被拒絕的情形、退回。
# 由 updater-test.sh 載入（不單獨執行）：用它的假指令、場景與斷言。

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
  mkdir -p "$plain/scripts/ops" && copy_updater_files "$plain/scripts/ops" && cp "$REPO/.env" "$plain/.env"
  OUT="$(cd "$plain" && "$BASH" "$plain/scripts/ops/updater.sh" once 2>&1)"
  assert_contains "$OUT" "installState=not_git" "不是 git 目錄"
  local outer="$CASE/outer"
  mkdir -p "$outer/inner/scripts/ops" && git init -q "$outer" && copy_updater_files "$outer/inner/scripts/ops" && cp "$REPO/.env" "$outer/inner/.env"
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
