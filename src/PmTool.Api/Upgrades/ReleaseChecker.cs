namespace PmTool.Api.Upgrades;

/// <summary>最近一次檢查的結果。失敗時保留上一次成功的清單：GitHub 偶爾連不上，不該讓已經知道的新版憑空消失。</summary>
/// <param name="CheckedAt">最近一次嘗試的時間（成功或失敗）；從沒檢查過是 null。</param>
/// <param name="Error">最近一次嘗試的失敗原因，成功是 null。</param>
public sealed record ReleaseSnapshot(DateTimeOffset? CheckedAt, string? Error, IReadOnlyList<ReleaseInfo> Releases)
{
    public static readonly ReleaseSnapshot Empty = new(null, null, []);
}

/// <summary>記憶體裡的最新發行版清單，背景的定期檢查與擁有者按「檢查」共用。同時來的檢查合併成一次。</summary>
public sealed partial class ReleaseChecker(ReleaseFeed feed, UpdatesOptions options, TimeProvider time, ILogger<ReleaseChecker> logger)
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private volatile ReleaseSnapshot _snapshot = ReleaseSnapshot.Empty;

    public bool IsEnabled => options.CheckEnabled;

    public ReleaseSnapshot Current => _snapshot;

    /// <summary>
    /// 問一次 GitHub。<paramref name="isManual"/> 時距離上一次嘗試不到 <see cref="UpgradeRules.ManualCheckCooldown"/> 就直接回目前的：
    /// 按鈕連按、或好幾個擁有者同時按，不該讓伺服器替他們反覆消耗 GitHub 對這個 IP 的未登入額度。
    /// 檢查關掉時什麼都不做。
    /// </summary>
    public async Task<ReleaseSnapshot> CheckAsync(bool isManual, CancellationToken cancellationToken)
    {
        if (!options.CheckEnabled)
        {
            return _snapshot;
        }

        await _gate.WaitAsync(cancellationToken);
        try
        {
            var now = time.GetUtcNow();
            if (isManual && _snapshot.CheckedAt is { } last && now - last < UpgradeRules.ManualCheckCooldown)
            {
                return _snapshot;
            }

            var result = await feed.FetchAsync(cancellationToken);
            _snapshot = result.Releases is { } releases
                ? new ReleaseSnapshot(now, null, releases)
                : _snapshot with { CheckedAt = now, Error = result.Error };
            if (result.Error is { } error)
            {
                LogCheckFailed(logger, error);
            }

            return _snapshot;
        }
        finally
        {
            _gate.Release();
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "檢查有沒有新版失敗：{Reason}。")]
    private static partial void LogCheckFailed(ILogger logger, string reason);
}

/// <summary>背景檢查的時間表。放進 DI 讓測試換成短的；正式的數字在 <see cref="UpgradeRules"/>。</summary>
public sealed record ReleaseCheckSchedule(TimeSpan FirstDelay, TimeSpan Interval)
{
    public static readonly ReleaseCheckSchedule Default = new(UpgradeRules.FirstCheckDelay, UpgradeRules.CheckInterval);
}

/// <summary>啟動 1 分鐘後檢查一次，之後每 12 小時一次。<c>Updates:CheckEnabled=false</c> 時不註冊。</summary>
public sealed class ReleaseCheckWorker(ReleaseChecker checker, ReleaseCheckSchedule schedule) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(schedule.FirstDelay, stoppingToken);
            using var timer = new PeriodicTimer(schedule.Interval);
            do
            {
                await RunOnceAsync(stoppingToken);
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // 程序要結束了，不是錯誤。
        }
    }

    /// <summary>跑一輪。任何例外都吞掉（檢查本身已經記了原因）：版本檢查失敗不能讓背景服務停止。</summary>
    public async Task RunOnceAsync(CancellationToken cancellationToken)
    {
        try
        {
            await checker.CheckAsync(isManual: false, cancellationToken);
        }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            // FetchAsync 只讓取消往外丟；其餘的意外不該讓整個檢查迴圈結束。
        }
    }
}
