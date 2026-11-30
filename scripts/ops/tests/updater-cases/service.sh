# shellcheck shell=bash
# 權杖與連線的安全、安裝與服務、status、prefetch。
# 由 updater-test.sh 載入（不單獨執行）：用它的假指令、場景與斷言。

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
  assert_contains "$(calls)" "curl -q --config -" "用 --config -（-q：不讀 ~/.curlrc）"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--proto =https" "說明檔只收 https"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--max-filesize" "有大小上限"
  assert_contains "$(grep 'kumi-release.txt' "$FAKE_LOG" | head -n 1)" "--max-time" "有逾時"
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | head -n 1)" "--max-time" "心跳有逾時"
}

t_insecure_urls() {
  new_case 0.1.0 0.2.0; base_env
  UPDATER_API_URL=http://example.com:8080 updater once
  assert_eq "$RC" 78 "http 連到非本機被拒"
  assert_contains "$OUT" "UPDATER_API_URL" "說明"
  UPDATER_API_URL=http://example.com:8080 UPDATER_ALLOW_INSECURE=1 updater once
  assert_eq "$RC" 0 "UPDATER_ALLOW_INSECURE=1 才放行"
  UPDATER_API_URL=https://example.com updater once
  assert_eq "$RC" 0 "https 照常"
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | tail -n 1)" "--proto =https" "https 的網址只收 https"
  updater once
  assert_contains "$(grep 'v1/updater/heartbeat' "$FAKE_LOG" | head -n 1)" "--proto =http " "本機的 http 照常（只收 http）"
  UPDATER_RELEASE_BASE_URL=http://example.com/dl updater upgrade 0.2.0
  assert_eq "$RC" 78 "說明檔的網址不能是 http"
  UPDATER_GIT_REMOTE='-evil' updater once
  assert_eq "$RC" 78 "git 遠端名稱不能以 - 開頭"
  UPDATER_API_URL='http://127.0.0.1:8080/x;y' updater once
  assert_eq "$RC" 78 "網址有多餘的東西"
  env_set "UPDATER_TOKEN=kup_short"
  updater once
  assert_eq "$RC" 78 "權杖格式不對"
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
