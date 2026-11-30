namespace PmTool.Api.Upgrades;

/// <summary>
/// 升級的協調：擁有者按「升級」只是在這裡留一個要求，主機上的更新程式輪詢心跳時領走（internal/HANDOFF-server-upgrade.md 第 2、5.2 節）。
/// api 只傳達「意圖」，不決定裝什麼；更新程式自己向 GitHub 確認版本。
/// 全部在記憶體（只有一個 api 程序）：重啟後要求沒了、擁有者再按一次；更新程式的狀態下一次心跳就補回來。
/// 所有狀態在同一把鎖裡改，心跳、按鈕與網頁的讀取來自不同的請求執行緒。
/// </summary>
public sealed class UpgradeCoordinator(TimeProvider time)
{
    private readonly Lock _gate = new();
    private DateTimeOffset? _lastSeenAt;
    private string? _installState;
    private SemanticVersion? _installedVersion;
    private UpgradeRun? _run;
    private PendingUpgrade? _pending;

    // 最近一個被領走的要求編號：取消時用來分辨「已經開始了」和「本來就沒有要求」。
    private Guid? _lastAdoptedRequestId;

    /// <summary>
    /// 記下一次心跳，回覆更新程式該做什麼：有等待中的要求、而且更新程式沒有正在跑別的升級時回 <c>upgrade</c>
    /// （回覆不改變要求，直到心跳帶著那個要求的編號回來才算被接手）；否則回 null。
    /// </summary>
    public PendingUpgrade? RecordHeartbeat(UpdaterHeartbeat heartbeat)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            _lastSeenAt = now;
            _installState = heartbeat.InstallState;
            _installedVersion = heartbeat.InstalledVersion;

            if (heartbeat.Run is { } run)
            {
                _run = run;
                // 領走了就算：即使晚了幾秒過了期限，那個升級確實已經在跑。
                if (_pending is { } adopted && adopted.RequestId == run.RunId)
                {
                    _lastAdoptedRequestId = adopted.RequestId;
                    _pending = null;
                }
            }

            ExpirePending(now);
            if (_pending is not { } pending || heartbeat.Run?.State == UpgradeRules.RunRunning)
            {
                return null;
            }

            _pending = pending with { IsHandedOut = true };
            return _pending;
        }
    }

    /// <summary>留下一個升級的要求。檢查的順序和第 5.1 節的錯誤表一致；<paramref name="isKnownRelease"/> 由呼叫的人用最近一次檢查的清單判斷。</summary>
    public UpgradeRequestResult RequestUpgrade(SemanticVersion version, bool isKnownRelease, UpgradeRequester requester)
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            ExpirePending(now);
            if (!IsOnline(now))
            {
                return new UpgradeRequestResult(UpgradeRequestOutcome.UpdaterOffline);
            }

            if (_installState != UpgradeRules.InstallReady)
            {
                return new UpgradeRequestResult(UpgradeRequestOutcome.InstallNotReady);
            }

            if (_pending is not null || _run?.State == UpgradeRules.RunRunning)
            {
                return new UpgradeRequestResult(UpgradeRequestOutcome.InProgress);
            }

            if (!isKnownRelease)
            {
                return new UpgradeRequestResult(UpgradeRequestOutcome.ReleaseUnknown);
            }

            var requestId = Guid.NewGuid();
            _pending = new PendingUpgrade(requestId, version, now, requester);
            return new UpgradeRequestResult(UpgradeRequestOutcome.Accepted, requestId);
        }
    }

    /// <summary>取消還沒被接手的要求。已經交給更新程式的（很可能已經開始）、或剛被接手而且還在跑的，回 <see cref="UpgradeCancelOutcome.AlreadyStarted"/>。</summary>
    public UpgradeCancelOutcome Cancel()
    {
        lock (_gate)
        {
            ExpirePending(time.GetUtcNow());
            if (_pending is { IsHandedOut: true })
            {
                return UpgradeCancelOutcome.AlreadyStarted;
            }

            if (_pending is not null)
            {
                _pending = null;
                return UpgradeCancelOutcome.Done;
            }

            return _run is { State: UpgradeRules.RunRunning } running && running.RunId == _lastAdoptedRequestId
                ? UpgradeCancelOutcome.AlreadyStarted
                : UpgradeCancelOutcome.Done;
        }
    }

    public UpdaterStatus Snapshot()
    {
        lock (_gate)
        {
            var now = time.GetUtcNow();
            ExpirePending(now);
            return new UpdaterStatus(_lastSeenAt, IsOnline(now), _installState, _installedVersion, _pending, _run);
        }
    }

    private bool IsOnline(DateTimeOffset now) => _lastSeenAt is { } seen && now - seen <= UpgradeRules.UpdaterOnlineWindow;

    private void ExpirePending(DateTimeOffset now)
    {
        if (_pending is { } pending && now - pending.RequestedAt > UpgradeRules.PendingRequestLifetime)
        {
            _pending = null;
        }
    }
}
