namespace PmTool.Api.Upgrades;

/// <summary>更新程式回報的一次升級執行（目前的或上一次的）。字串的值見 <see cref="UpgradeRules"/>。</summary>
public sealed record UpgradeRun(
    Guid RunId,
    string FromVersion,
    string ToVersion,
    string State,
    string? Step,
    string? Error,
    DateTimeOffset StartedAt,
    DateTimeOffset? FinishedAt,
    string? BackupFile);

public sealed record UpgradeRequester(Guid Id, string Name);

/// <param name="IsHandedOut">已經在某次心跳的回應裡交給更新程式：它很可能已經開始做了，取消不再有意義。</param>
public sealed record PendingUpgrade(
    Guid RequestId, SemanticVersion Version, DateTimeOffset RequestedAt, UpgradeRequester RequestedBy, bool IsHandedOut = false);

/// <summary>更新程式的一次心跳（已經過格式檢查）。</summary>
public sealed record UpdaterHeartbeat(string InstallState, SemanticVersion? InstalledVersion, UpgradeRun? Run);

/// <summary>更新程式現在的樣子，給網頁看。</summary>
public sealed record UpdaterStatus(
    DateTimeOffset? LastSeenAt,
    bool IsOnline,
    string? InstallState,
    SemanticVersion? InstalledVersion,
    PendingUpgrade? Pending,
    UpgradeRun? Run);

public enum UpgradeRequestOutcome
{
    Accepted,
    UpdaterOffline,
    InstallNotReady,
    InProgress,
    ReleaseUnknown,
}

public sealed record UpgradeRequestResult(UpgradeRequestOutcome Outcome, Guid? RequestId = null);

public enum UpgradeCancelOutcome
{
    /// <summary>取消了，或本來就沒有要取消的（兩者對呼叫的人一樣）。</summary>
    Done,
    AlreadyStarted,
}
