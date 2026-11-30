# shellcheck shell=bash
# 審查後補的防護：status.sh、鎖的身分、failed 之後擋網頁的要求、重放與反覆嘗試、映像檔的來源、
# 服務的重啟迴圈、與 deploy-local／restore 共用的鎖、各種小的保護。
# 由 updater-test.sh 載入（不單獨執行）：用它的假指令、場景與斷言。

GUID_A=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee
GUID_B=bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee
GUID_C=cccccccc-bbbb-cccc-dddd-eeeeeeeeeeee

# web_request <編號> <版本>：api 的第一次心跳回應帶一個升級要求，跑 run（最多兩輪）。
web_request() {
  printf 'serverVersion=%s\naction=upgrade\nrequest=%s\nversion=%s\n' "$(cat "$FAKE_DIR/server_version")" "$1" "$2" >"$FAKE_DIR/heartbeat_once_response"
  UPDATER_RUN_ITERATIONS=2 updater run
}

history_file() { printf '%s/data/updater/history' "$REPO"; }

# 鎖用「pid 加程序的啟動時間」認人。lock_write <pid> [啟動時間]：沒給啟動時間就用那個 pid 真的啟動時間。
lock_write() {
  local start="${2:-}"
  [[ -n "$start" ]] || start="$( . "$REAL_OPS/lib.sh"; ops_proc_start "$1")"
  mkdir -p "$REPO/data/updater/lock"
  printf '%s' "$start" >"$REPO/data/updater/lock/start"
  printf '%s' "$1" >"$REPO/data/updater/lock/pid"
}

# ---------------------------------------------------------------- status.sh 的更新程式一段

t_status_sh_shows_updater() {
  new_case 0.1.0 0.2.0; base_env
  export UPDATER_OS=Darwin
  OUT="$(cd "$REPO" && "$BASH" "$REPO/scripts/ops/status.sh" 2>&1)"; RC=$?
  assert_not_contains "$OUT" "show_updater" "show_updater 有定義（沒有 command not found）"
  if ((RC == 127)); then fail "status.sh 不該以 127 結束"; else pass; fi
  assert_contains "$OUT" "更新程式" "印出更新程式的一段"
  assert_contains "$OUT" "已設定權杖" "有權杖時印設定"
  assert_contains "$OUT" "安裝的版本：0.1.0" "安裝的版本"
  assert_not_contains "$OUT" "kup_" "不印權杖"

  sed -i.bak '/^UPDATER_TOKEN=/d' "$REPO/.env"; rm -f "$REPO/.env.bak"
  OUT="$(cd "$REPO" && "$BASH" "$REPO/scripts/ops/status.sh" 2>&1)"
  assert_contains "$OUT" "更新程式：沒有設定" "沒設權杖就一行「沒有設定」"
  assert_not_contains "$OUT" "上一次執行" "沒設權杖不印其他"
}

t_status_sh_lists_failed_run_as_problem() {
  new_case 0.1.0 0.2.0; base_env
  export UPDATER_OS=Darwin
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"; : >"$FAKE_DIR/deploy_fail_0.1.0"
  updater upgrade 0.2.0
  OUT="$(cd "$REPO" && "$BASH" "$REPO/scripts/ops/status.sh" 2>&1)"; RC=$?
  assert_eq "$RC" 1 "有問題就以 1 結束"
  assert_contains "$OUT" "上一次執行：v0.1.0 → v0.2.0，failed（rollback_failed）" "上一次的執行"
  assert_contains "$OUT" "上一次升級失敗（rollback_failed）" "failed 列進問題"
  assert_contains "$OUT" "updater.sh acknowledge" "告訴人處理完怎麼確認"
}

# ---------------------------------------------------------------- 鎖要認得「真的是那個更新程式」

t_lock_pid_reused_by_other_process() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  sleep 30 & local stranger=$!
  # pid 還活著，可是啟動時間和記下的不同：重開機之後 pid 被別的程序用掉。
  lock_write "$stranger" "Mon Jan  1 00:00:00 2001"
  updater upgrade 0.2.0
  kill "$stranger" 2>/dev/null
  assert_eq "$(state_get runState)" succeeded "pid 存在但不是更新程式：鎖算過期，接手"
  assert_no_file "$REPO/data/updater/lock" "做完放掉鎖"
}

t_lock_live_holder_still_blocks() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  sleep 30 & local holder=$!
  lock_write "$holder"
  updater upgrade 0.2.0
  kill "$holder" 2>/dev/null
  assert_eq "$RC" 1 "pid 與啟動時間都對：鎖有效"
  assert_contains "$(bodies)" "runError=busy" "回報 busy"
}

t_interrupted_ignores_reused_pid() {
  new_case 0.1.0 0.2.0; base_env
  mkdir -p "$REPO/data/updater"
  printf 'runId=11111111-2222-3333-4444-555555555555\nrunFrom=0.1.0\nrunTo=0.2.0\nrunState=running\nrunStep=deploy\nrunError=\nrunStartedAt=1700000000\nrunFinishedAt=\nrunBackup=\n' >"$REPO/data/updater/state"
  sleep 30 & local stranger=$!
  lock_write "$stranger" "Mon Jan  1 00:00:00 2001"
  UPDATER_RUN_ITERATIONS=1 updater run
  kill "$stranger" 2>/dev/null
  assert_eq "$(state_get runError)" interrupted "pid 被別的程序用掉：還是要標成 interrupted"
}

# ---------------------------------------------------------------- failed 之後網頁的要求一律拒絕

t_failed_blocks_web_requests_but_not_manual() {
  new_case 0.1.0 0.2.0 0.3.0; base_env
  write_manifest 0.2.0; write_manifest 0.3.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"; : >"$FAKE_DIR/deploy_fail_0.1.0"
  updater upgrade 0.2.0
  local failed_id
  failed_id="$(state_get runId)"
  assert_eq "$(state_get runState)" failed "前提：上一次是 failed"
  : >"$FAKE_LOG"; rm -f "$FAKE_DIR/heartbeat_bodies"
  web_request "$GUID_A" 0.3.0
  assert_eq "$(state_get runId)" "$failed_id" "不覆寫狀態檔"
  assert_eq "$(state_get runError)" rollback_failed "狀態檔的內容照舊"
  assert_contains "$(bodies)" "runId=$GUID_A" "用心跳報一次"
  assert_contains "$(bodies)" "runState=rejected" "是 rejected"
  assert_contains "$(bodies)" "runError=needs_attention" "needs_attention"
  assert_not_contains "$(calls)" "docker pull" "什麼都沒做"
  assert_eq "$(head_tag)" v0.1.0 "工作目錄沒動"

  rm -f "$FAKE_DIR/deploy_fail_0.1.0"
  updater upgrade 0.3.0
  assert_eq "$(state_get runState)" succeeded "在主機上手動升級照樣可以（有人在場）"
}

t_acknowledge_clears_failed() {
  new_case 0.1.0 0.2.0 0.3.0; base_env
  write_manifest 0.2.0; write_manifest 0.3.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"; : >"$FAKE_DIR/deploy_fail_0.1.0"
  updater upgrade 0.2.0
  updater acknowledge
  assert_eq "$RC" 0 "acknowledge 成功"
  assert_contains "$OUT" "rollback_failed" "印出原本的內容"
  assert_contains "$OUT" "v0.2.0" "含版本"
  assert_eq "$(state_get runState)" "" "failed 的狀態清掉了"
  assert_contains "$(cat "$(history_file)")" "failed|rollback_failed" "歷史記錄照舊留著"
  rm -f "$FAKE_DIR/deploy_fail_0.1.0"
  web_request "$GUID_A" 0.3.0
  assert_eq "$(state_get runState)" succeeded "確認之後網頁的要求照常"

  updater acknowledge
  assert_eq "$RC" 0 "沒有 failed 時也不算錯"
  assert_contains "$OUT" "沒有" "說明沒有要確認的"
  assert_eq "$(state_get runState)" succeeded "不是 failed 的狀態不動"
}

# ---------------------------------------------------------------- 歷史記錄

t_history_records_every_run() {
  new_case 0.1.0 0.2.0 0.3.0; base_env
  write_manifest 0.2.0; write_manifest 0.3.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"
  updater upgrade 0.2.0
  rm -f "$FAKE_DIR/deploy_fail_0.2.0"
  web_request "$GUID_A" 0.3.0
  local hist first last
  hist="$(cat "$(history_file)")"
  first="$(printf '%s\n' "$hist" | head -n 1)"
  last="$(printf '%s\n' "$hist" | tail -n 1)"
  assert_eq "$(printf '%s\n' "$hist" | wc -l | tr -d ' ')" 2 "每次執行一行"
  assert_contains "$first" "|0.1.0|0.2.0|rolled_back|deploy_failed|20260101-000000-pre-upgrade.dump|manual" "第一行：退回，手動"
  assert_contains "$last" "|$GUID_A|0.1.0|0.3.0|succeeded||20260101-000000-pre-upgrade.dump|web" "第二行：成功，網頁"
  updater status
  assert_contains "$OUT" "最近的執行" "status 列出最近的記錄"
  assert_contains "$OUT" "v0.1.0 → v0.2.0" "含被後來蓋掉的那一次"
  # 超過 5 筆只顯示最近 5 筆
  local i
  for i in 1 2 3 4 5 6; do printf '%s|%s|0.0.1|0.0.2|succeeded||x.dump|manual\n' "$((1700000000 + i))" "$GUID_B" >>"$(history_file)"; done
  updater status
  assert_not_contains "$OUT" "v0.1.0 → v0.2.0" "只顯示最近 5 筆"
}

# ---------------------------------------------------------------- 重放與反覆嘗試

t_replayed_request_is_ignored() {
  new_case 0.1.0 0.2.0 0.3.0; base_env
  write_manifest 0.2.0; write_manifest 0.3.0
  web_request "$GUID_A" 0.2.0
  assert_eq "$(state_get runState)" succeeded "第一次照常"
  assert_contains "$(cat "$REPO/data/updater/seen-requests")" "$GUID_A" "記下處理過的編號"
  : >"$FAKE_LOG"; rm -f "$FAKE_DIR/heartbeat_bodies"
  web_request "$GUID_A" 0.3.0
  assert_eq "$(head_tag)" v0.2.0 "同一個編號再出現：不執行"
  assert_not_contains "$(calls)" "docker pull" "沒拉任何東西"
  assert_not_contains "$(bodies)" "runTo=0.3.0" "也不回報"
  web_request "$GUID_B" 0.3.0
  assert_eq "$(head_tag)" v0.3.0 "新的編號照常"
}

t_seen_requests_keeps_recent() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  mkdir -p "$REPO/data/updater"
  local i
  for i in $(seq 1 80); do printf '00000000-0000-4000-8000-%012d\n' "$i" >>"$REPO/data/updater/seen-requests"; done
  web_request "$GUID_A" 0.2.0
  local n
  n="$(wc -l <"$REPO/data/updater/seen-requests" | tr -d ' ')"
  if ((n >= 20 && n <= 60)); then pass; else fail "只留最近的一些（至少 20）" "實際 $n 行"; fi
  assert_contains "$(cat "$REPO/data/updater/seen-requests")" "$GUID_A" "新的在裡面"
  assert_contains "$(cat "$REPO/data/updater/seen-requests")" "000000000080" "最近的還在"
}

t_cooldown_after_rollback() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" rolled_back "前提：退回了"
  rm -f "$FAKE_DIR/deploy_fail_0.2.0"; : >"$FAKE_LOG"; rm -f "$FAKE_DIR/heartbeat_bodies"
  web_request "$GUID_A" 0.2.0
  assert_contains "$(bodies)" "runError=cooldown" "1 小時內同一版：cooldown"
  assert_contains "$(bodies)" "runState=rejected" "rejected"
  assert_eq "$(head_tag)" v0.1.0 "沒動"
  assert_eq "$(state_get runState)" rolled_back "不覆寫狀態檔"
  # 時間過了 1 小時：放行
  awk -F'|' -v OFS='|' '{ $1 = $1 - 7200; print }' "$(history_file)" >"$CASE/h.tmp" && mv "$CASE/h.tmp" "$(history_file)"
  web_request "$GUID_B" 0.2.0
  assert_eq "$(state_get runState)" succeeded "過了冷卻就能再試"
}

t_manual_upgrade_ignores_cooldown_and_limit() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  : >"$FAKE_DIR/deploy_fail_0.2.0"
  updater upgrade 0.2.0
  rm -f "$FAKE_DIR/deploy_fail_0.2.0"
  local i now
  now="$(date +%s)"
  for i in 1 2 3 4; do printf '%s|%s|0.1.0|0.9.9|rolled_back|deploy_failed||web\n' "$now" "$GUID_B" >>"$(history_file)"; done
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" succeeded "手動升級不受冷卻與次數限制"
}

t_too_many_web_attempts() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  mkdir -p "$REPO/data/updater"
  local i now
  now="$(date +%s)"
  # 被拒絕的不算：三筆 rejected 加兩筆真的執行，還沒到上限。
  for i in 1 2 3; do printf '%s|%s|0.1.0|0.9.9|rejected|busy||web\n' "$now" "$GUID_B" >>"$(history_file)"; done
  for i in 1 2; do printf '%s|%s|0.1.0|0.9.9|rolled_back|deploy_failed||web\n' "$now" "$GUID_B" >>"$(history_file)"; done
  web_request "$GUID_A" 0.2.0
  assert_eq "$(state_get runState)" succeeded "被拒絕的不算次數"

  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  mkdir -p "$REPO/data/updater"
  for i in 1 2 3; do printf '%s|%s|0.1.0|0.9.9|rolled_back|deploy_failed||web\n' "$now" "$GUID_B" >>"$(history_file)"; done
  : >"$FAKE_LOG"; rm -f "$FAKE_DIR/heartbeat_bodies"
  web_request "$GUID_A" 0.2.0
  assert_contains "$(bodies)" "runError=too_many_attempts" "24 小時內網頁來的執行滿 3 次：拒絕"
  assert_eq "$(head_tag)" v0.1.0 "沒動"

  # 超過 24 小時的不算
  awk -F'|' -v OFS='|' '{ $1 = $1 - 100000; print }' "$(history_file)" >"$CASE/h.tmp" && mv "$CASE/h.tmp" "$(history_file)"
  web_request "$GUID_C" 0.2.0
  assert_eq "$(state_get runState)" succeeded "舊的記錄不算"
}

# ---------------------------------------------------------------- 映像檔的來源

t_image_prefix() {
  new_case 0.1.0 0.2.0; base_env
  local good_commit
  good_commit="$(commit_of 0.2.0)"
  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=ghcr.io/other/kumi-api@sha256:%s\nbackup=%s\n' "$good_commit" "$(rep a 64)" "$IMG_BACKUP")"
  updater upgrade 0.2.0
  expect_rejected manifest_invalid "映像檔不在 UPDATER_IMAGE_PREFIX 底下"
  assert_not_contains "$(calls)" "docker pull" "沒拉"

  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=-ghcr.io/example/kumi-api@sha256:%s\nbackup=%s\n' "$good_commit" "$(rep a 64)" "$IMG_BACKUP")"
  updater upgrade 0.2.0
  expect_rejected manifest_invalid "映像檔的第一個字元是 -"

  # 前綴只比到路徑的邊界：ghcr.io/example-evil/ 不算 ghcr.io/example/
  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=ghcr.io/example-evil/kumi-api@sha256:%s\nbackup=%s\n' "$good_commit" "$(rep a 64)" "$IMG_BACKUP")"
  updater upgrade 0.2.0
  expect_rejected manifest_invalid "前綴要連 / 一起比"

  # 預設的前綴是 ghcr.io/omarhung/
  unset UPDATER_IMAGE_PREFIX
  write_raw_manifest 0.2.0 "$(printf 'format=1\nversion=0.2.0\ncommit=%s\nmin_from=0.1.0\napi=ghcr.io/omarhung/kumi-api@sha256:%s\nbackup=ghcr.io/omarhung/kumi-backup@sha256:%s\n' "$good_commit" "$(rep a 64)" "$(rep b 64)")"
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" succeeded "預設前綴 ghcr.io/omarhung/"

  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  unset UPDATER_IMAGE_PREFIX
  updater upgrade 0.2.0
  expect_rejected manifest_invalid "預設前綴不收 ghcr.io/example/"
  UPDATER_IMAGE_PREFIX='bad prefix' updater upgrade 0.2.0
  assert_eq "$RC" 78 "前綴的格式不對是設定錯誤"
}

t_image_revision_label_mismatch() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  mkdir -p "$FAKE_DIR/labels"
  printf '%s' "$(rep 9 40)" >"$FAKE_DIR/labels/$(printf '%s' "$IMG_API" | tr '/:@' '___')"
  updater upgrade 0.2.0
  expect_rejected image_mismatch "映像檔的 revision 標籤和說明檔的提交不同"
  assert_eq "$(cat "$FAKE_DIR/images/pm-tool-api")" old-api "還沒切換：映像檔沒換"
  assert_not_contains "$(calls)" "deploy " "沒有部署"
}

t_image_revision_label_missing() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  mkdir -p "$FAKE_DIR/labels"
  : >"$FAKE_DIR/labels/$(printf '%s' "$IMG_API" | tr '/:@' '___')"
  updater upgrade 0.2.0
  expect_rejected image_mismatch "沒有 revision 標籤也算不符"
}

# ---------------------------------------------------------------- 升級開始時的原本提交

t_rollback_uses_original_commit_not_tag() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  local orig
  orig="$(git -C "$REPO" rev-parse HEAD)"
  : >"$FAKE_DIR/deploy_fail_0.2.0"
  printf 'v0.1.0' >"$FAKE_DIR/deploy_deltag_0.2.0"
  updater upgrade 0.2.0
  assert_eq "$(state_get runState)" rolled_back "標籤中途被刪掉也退得回去"
  assert_eq "$(git -C "$REPO" rev-parse HEAD)" "$orig" "退回的是升級開始時的提交"
}

# ---------------------------------------------------------------- 安裝與設定錯誤

t_root_install_hands_state_dir_to_service_user() {
  new_case 0.1.0 0.2.0; base_env
  export UPDATER_OS=Linux
  FAKE_UID=0 updater install
  assert_contains "$(calls)" "chown -R $(/usr/bin/id -un) $REPO/data/updater" "root 安裝：狀態資料夾交給服務的帳號"
  : >"$FAKE_LOG"
  export UPDATER_OS=Darwin
  FAKE_UID=1000 updater install
  assert_not_contains "$(calls)" "chown" "不是 root 不 chown"
}

t_config_errors_exit_78() {
  new_case 0.1.0 0.2.0; base_env
  sed -i.bak '/^UPDATER_TOKEN=/d' "$REPO/.env"; rm -f "$REPO/.env.bak"
  updater run
  assert_eq "$RC" 78 "沒有權杖：設定錯誤 78"
  assert_contains "$OUT" "UPDATER_TOKEN" "說明原因"
  env_set "UPDATER_TOKEN=kup_short"
  updater run
  assert_eq "$RC" 78 "權杖格式不對：78"
  sed -i.bak '/^UPDATER_TOKEN=/d' "$REPO/.env"; rm -f "$REPO/.env.bak"
  env_set "UPDATER_TOKEN=$TOKEN"
  UPDATER_API_URL=ftp://example.com updater run
  assert_eq "$RC" 78 "網址不對：78"
  UPDATER_API_URL=http://example.com updater run
  assert_eq "$RC" 78 "http 連到非本機：78"
}

t_run_exits_78_when_state_dir_not_writable() {
  new_case 0.1.0 0.2.0; base_env
  # data 是一個檔案：連 root 都建不了 data/updater。
  : >"$REPO/data"
  updater run
  assert_eq "$RC" 78 "狀態資料夾寫不進去：78"
  assert_contains "$OUT" "狀態資料夾" "說清楚原因"
}

t_run_waits_before_config_exit() {
  new_case 0.1.0 0.2.0; base_env
  sed -i.bak '/^UPDATER_TOKEN=/d' "$REPO/.env"; rm -f "$REPO/.env.bak"
  local t0 t1
  t0="$(date +%s)"
  UPDATER_CONFIG_ERROR_SECONDS=2 updater run
  t1="$(date +%s)"
  if ((t1 - t0 >= 2)); then pass; else fail "run 遇到設定錯誤先等一下再結束（launchd 才不會一直重啟）" "只等了 $((t1 - t0)) 秒"; fi
  t0="$(date +%s)"
  UPDATER_CONFIG_ERROR_SECONDS=5 updater status
  t1="$(date +%s)"
  if ((t1 - t0 < 3)); then pass; else fail "只有 run 會等"; fi
}

t_service_templates() {
  new_case 0.1.0 0.2.0; base_env
  assert_contains "$(cat "$REPO/deploy/updater/kumi-updater.service")" "RestartPreventExitStatus=78" "systemd：設定錯誤不重啟"
  assert_contains "$(cat "$REPO/deploy/updater/kumi.updater.plist")" "<key>KeepAlive</key>" "launchd 照常 KeepAlive（結束代碼判斷不了，靠腳本先等）"
}

t_launchd_log_rotation() {
  new_case 0.1.0 0.2.0; base_env
  mkdir -p "$REPO/data/updater"
  head -c 1100000 /dev/zero | tr '\0' 'x' >"$REPO/data/updater/launchd.log"
  UPDATER_RUN_ITERATIONS=1 updater run
  assert_file "$REPO/data/updater/launchd.log.1" "launchd.log 超過 1 MiB 換檔"
}

# ---------------------------------------------------------------- 和 deploy-local、restore 共用的鎖

t_deploy_local_and_restore_respect_the_lock() {
  new_case 0.1.0 0.2.0; base_env
  sleep 30 & local holder=$!
  lock_write "$holder"
  OUT="$(cd "$REPO" && "$BASH" "$REPO/scripts/ops/deploy-local-real.sh" --no-build 2>&1)"; RC=$?
  assert_eq "$RC" 1 "deploy-local 拿不到鎖就停"
  assert_contains "$OUT" "更新程式正在升級" "說明原因"
  : >"$CASE/x.dump"
  OUT="$(cd "$REPO" && "$BASH" "$REPO/scripts/ops/restore.sh" "$CASE/x.dump" --yes 2>&1)"; RC=$?
  assert_eq "$RC" 1 "restore 拿不到鎖就停"
  assert_contains "$OUT" "更新程式正在升級" "restore 也說明原因"
  assert_not_contains "$(calls)" "docker compose" "什麼都沒動"
  kill "$holder" 2>/dev/null
}

t_lock_inheritance() {
  new_case 0.1.0 0.2.0; base_env
  sleep 30 & local holder=$!
  lock_write "$holder"
  local ok bad
  ok="$(cd "$REPO" && KUMI_OPS_LOCK_HELD="$holder" "$BASH" -c ". '$REPO/scripts/ops/lib.sh'; ops_lock_guard 停下; echo held=\$OPS_LOCK_HELD" 2>&1)"
  assert_contains "$ok" "held=0" "更新程式交下來的鎖：繼承，不重複拿也不放"
  assert_file "$REPO/data/updater/lock" "繼承的鎖不被放掉"
  bad="$(cd "$REPO" && KUMI_OPS_LOCK_HELD=1 "$BASH" -c ". '$REPO/scripts/ops/lib.sh'; ops_lock_guard 停下" 2>&1)"
  assert_contains "$bad" "更新程式正在升級" "編號不是持鎖的那個程序：不認"
  # 沒人拿鎖：拿到、放掉
  kill "$holder" 2>/dev/null; rm -rf "$REPO/data/updater/lock"
  ok="$(cd "$REPO" && "$BASH" -c ". '$REPO/scripts/ops/lib.sh'; ops_lock_guard 停下; test -d '$REPO/data/updater/lock' && echo took; ops_lock_release; test -d '$REPO/data/updater/lock' || echo released" 2>&1)"
  assert_contains "$ok" "took" "平常自己拿鎖"
  assert_contains "$ok" "released" "放掉"
}

t_updater_hands_lock_to_deploy() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  updater upgrade 0.2.0
  assert_contains "$(grep 'deploy 0.2.0' "$FAKE_LOG")" "lockheld=" "交給 deploy-local"
  assert_not_contains "$(grep 'deploy 0.2.0' "$FAKE_LOG")" "lockheld=none" "帶的是持鎖程序的編號"
  assert_contains "$(grep 'deploy 0.2.0' "$FAKE_LOG")" "lc=unset" "deploy-local 拿到的語系和原本一樣（更新程式自己用 LC_ALL=C）"
}

# ---------------------------------------------------------------- 小的保護

t_curl_and_git_hardening() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  updater upgrade 0.2.0
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | head -n 1)" "curl -q --config -" "-q：不讀 ~/.curlrc"
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | head -n 1)" "--noproxy *" "本機的 api 不走代理"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "curl -q " "下載也不讀 ~/.curlrc"
  assert_not_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--noproxy" "說明檔的下載不改代理設定"
  UPDATER_API_URL=https://example.com updater once
  assert_not_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | tail -n 1)" "--noproxy" "遠端的 api 照環境的代理設定"
  local fetch_line
  fetch_line="$(grep ' fetch ' "$FAKE_LOG" | head -n 1)"
  assert_contains "$fetch_line" "http.lowSpeedLimit=1000" "git fetch 有最低速度"
  assert_contains "$fetch_line" "http.lowSpeedTime=60" "git fetch 有低速逾時"
  assert_contains "$fetch_line" "GIT_TERMINAL_PROMPT=0" "git fetch 不問帳密"
  assert_contains "$(grep 'status --porcelain' "$FAKE_LOG" | head -n 1)" "--no-optional-locks" "git status 不搶鎖"
}

t_intervals_must_be_at_least_one() {
  new_case 0.1.0 0.2.0; base_env
  local out
  out="$(cd "$REPO" && "$BASH" -c ". '$REPO/scripts/ops/lib.sh'; . '$REPO/scripts/ops/updater/config.sh'; positive_or_default 0 5; positive_or_default 3 5; positive_or_default abc 5; positive_or_default 007 5" 2>&1)"
  assert_eq "$out" "5357" "0 與不是數字都用預設值"
}

t_heartbeat_loop_stops_when_main_is_killed() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  printf '10' >"$FAKE_DIR/deploy_sleep_0.2.0"
  (cd "$REPO" && exec "$BASH" "$REPO/scripts/ops/updater.sh" upgrade 0.2.0) >/dev/null 2>&1 &
  local pid=$! n1 n2
  sleep 4
  kill -9 "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
  sleep 3
  n1="$(wc -l <"$FAKE_DIR/heartbeat_bodies" | tr -d ' ')"
  sleep 3
  n2="$(wc -l <"$FAKE_DIR/heartbeat_bodies" | tr -d ' ')"
  assert_eq "$n2" "$n1" "主程序被殺之後背景的心跳不再送"
}
