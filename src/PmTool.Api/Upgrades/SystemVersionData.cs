namespace PmTool.Api.Upgrades;

/// <summary><c>GET /v1/system/version</c> 的回應形狀（第 5.1 節）。字串的值是合約。</summary>
internal sealed record SystemVersionData(CurrentVersionData Current, ReleasesData Releases, UpdaterData Updater)
{
    public static SystemVersionData From(
        ServerBuildInfo build, UpdatesOptions options, ReleaseSnapshot snapshot, UpdaterStatus status) =>
        new(
            new CurrentVersionData(build.Version.ToString(), build.Commit, build.SourceDate, build.Build, build.IsDirty, options.DeployedAt),
            new ReleasesData(
                options.CheckEnabled,
                snapshot.CheckedAt,
                snapshot.Error,
                options.ReleasesPageUrl,
                snapshot.Releases.FirstOrDefault(),
                [.. NewerThan(snapshot, build.Version).Take(UpgradeRules.MaxNewerReleases)]),
            UpdaterData.From(options.UpdaterToken is not null, status));

    /// <summary>
    /// 最近一次成功檢查的清單裡比目前新的全部版本，新的在前。升級的要求用它判斷「版本在不在清單裡」（不截斷：
    /// 落後很多版時，<c>min_from</c> 可能要求先升到中間的舊版本）；畫面上只顯示前 <see cref="UpgradeRules.MaxNewerReleases"/> 個。
    /// </summary>
    public static IReadOnlyList<ReleaseInfo> NewerThan(ReleaseSnapshot snapshot, SemanticVersion current) =>
        [.. snapshot.Releases.Where(release => release.Parsed > current)];
}

/// <param name="UpdatedAt">上一次部署（更新）的時間，見 <see cref="UpdatesOptions.DeployedAt"/>；沒設是 null。</param>
internal sealed record CurrentVersionData(string Version, string? Commit, string? SourceDate, string Build, bool Dirty, DateTimeOffset? UpdatedAt);

internal sealed record ReleasesData(
    bool CheckEnabled,
    DateTimeOffset? CheckedAt,
    string? CheckError,
    string ReleasesUrl,
    ReleaseInfo? Latest,
    IReadOnlyList<ReleaseInfo> Newer);

/// <summary>沒設憑證（<c>configured</c> 是 false）時 <c>online</c> 一定是 false、其餘是 null。</summary>
internal sealed record UpdaterData(
    bool Configured,
    bool Online,
    DateTimeOffset? LastSeenAt,
    string? InstallState,
    string? InstalledVersion,
    PendingUpgradeData? Pending,
    UpgradeRun? Run)
{
    public static UpdaterData From(bool isConfigured, UpdaterStatus status) => isConfigured
        ? new UpdaterData(
            true,
            status.IsOnline,
            status.LastSeenAt,
            status.InstallState,
            status.InstalledVersion?.ToString(),
            status.Pending is { } pending ? PendingUpgradeData.From(pending) : null,
            status.Run)
        : new UpdaterData(false, false, null, null, null, null, null);
}

internal sealed record PendingUpgradeData(Guid RequestId, string Version, DateTimeOffset RequestedAt, UpgradeRequester RequestedBy)
{
    public static PendingUpgradeData From(PendingUpgrade pending) =>
        new(pending.RequestId, pending.Version.ToString(), pending.RequestedAt, pending.RequestedBy);
}

internal sealed record UpgradeRequestBody(string Version);

internal sealed record UpgradeAcceptedData(Guid RequestId);
