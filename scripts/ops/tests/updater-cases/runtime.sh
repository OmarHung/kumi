# shellcheck shell=bash
# 中斷、鎖、run 迴圈、心跳的回應。
# 由 updater-test.sh 載入（不單獨執行）：用它的假指令、場景與斷言。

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
  lock_write "$holder"
  UPDATER_RUN_ITERATIONS=1 updater run
  kill "$holder" 2>/dev/null
  assert_eq "$(state_get runState)" running "別的程序正在跑就不動"
}

t_lock() {
  new_case 0.1.0 0.2.0; base_env
  write_manifest 0.2.0
  sleep 30 & local holder=$!
  lock_write "$holder"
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
