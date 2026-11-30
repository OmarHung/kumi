namespace PmTool.Api.Upgrades;

/// <summary>版本檢查與升級的固定數字與字串（internal/HANDOFF-server-upgrade.md 第 4、5 節）。對外的字串是合約，不能改名。</summary>
public static class UpgradeRules
{
    /// <summary>背景檢查的間隔。</summary>
    public static readonly TimeSpan CheckInterval = TimeSpan.FromHours(12);

    /// <summary>啟動後多久做第一次檢查：讓啟動先完成，不和遷移、就緒檢查搶資源。</summary>
    public static readonly TimeSpan FirstCheckDelay = TimeSpan.FromMinutes(1);

    /// <summary>手動檢查至少隔多久才再問一次 GitHub。</summary>
    public static readonly TimeSpan ManualCheckCooldown = TimeSpan.FromSeconds(60);

    public static readonly TimeSpan FeedTimeout = TimeSpan.FromSeconds(10);

    public const int MaxFeedBytes = 2 * 1024 * 1024;

    /// <summary>每個版本的說明最多幾個字（UTF-16 的字元）。</summary>
    public const int MaxNotesLength = 20_000;

    /// <summary>向 GitHub 要幾筆；正式版以外的（草稿、預覽版）也算在內，所以不會全部都用得上。</summary>
    public const int FeedPageSize = 30;

    /// <summary>清單裡「比目前新」的最多給幾個。</summary>
    public const int MaxNewerReleases = 10;

    /// <summary>更新程式幾秒內有心跳才算在線。</summary>
    public static readonly TimeSpan UpdaterOnlineWindow = TimeSpan.FromSeconds(45);

    /// <summary>等待中的要求沒被接手就作廢的期限。</summary>
    public static readonly TimeSpan PendingRequestLifetime = TimeSpan.FromSeconds(120);

    /// <summary>心跳的本文上限（位元組）。</summary>
    public const int MaxHeartbeatBodyBytes = 4 * 1024;

    public const int HeartbeatProtocol = 1;

    /// <summary>檢查失敗的原因代碼（<c>checkError</c>）。</summary>
    public const string CheckErrorUnreachable = "unreachable";

    public const string CheckErrorRateLimited = "rate_limited";

    public const string CheckErrorInvalidResponse = "invalid_response";

    public const string InstallReady = "ready";

    public static readonly IReadOnlySet<string> InstallStates =
        new HashSet<string>(StringComparer.Ordinal) { InstallReady, "not_git", "dirty", "not_release", "unknown" };

    public const string RunRunning = "running";

    public static readonly IReadOnlySet<string> RunStates =
        new HashSet<string>(StringComparer.Ordinal) { RunRunning, "succeeded", "failed", "rolled_back", "rejected" };

    public static readonly IReadOnlySet<string> RunSteps =
        new HashSet<string>(StringComparer.Ordinal) { "preflight", "backup", "fetch", "pull", "switch", "deploy", "verify", "rollback" };

    /// <summary>主機更新程式的機器憑證：<c>kup_</c> 加 43 個 base64url 字元（32 位元組）。</summary>
    public const string UpdaterTokenPrefix = "kup_";
}
