using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using PmTool.Api.Json;
using PmTool.Api.Responses;
using PmTool.Api.Security;
using PmTool.Api.Upgrades;
using PmTool.Identity;

namespace PmTool.Api.Endpoints;

/// <summary>
/// 後台的版本檢查與一鍵升級（組織擁有者，internal/HANDOFF-server-upgrade.md 第 5.1 節）。只能用網頁的 Cookie：不宣告權杖範圍，
/// 個人存取權杖與 OAuth 權杖一律 403。「只有擁有者」每次問身分模組，不看登入當時的角色（和主機 AI 代理一樣）：
/// 被降權或停用之後，下一個請求就不能再按升級。
/// </summary>
internal static class SystemVersionEndpoints
{
    private const string VersionRoute = "/system/version";
    private const string UpgradeRoute = "/system/upgrade";

    public static RouteGroupBuilder MapSystemVersionEndpoints(this RouteGroupBuilder v1)
    {
        v1.MapGet(VersionRoute, GetAsync).WithName("GetSystemVersion");
        v1.MapPost(VersionRoute + "/check", CheckAsync).WithName("CheckSystemVersion");
        v1.MapPost(UpgradeRoute, RequestUpgradeAsync).WithName("RequestSystemUpgrade");
        v1.MapDelete(UpgradeRoute, CancelUpgradeAsync).WithName("CancelSystemUpgrade");
        return v1;
    }

    private static async Task<IResult> GetAsync(
        HttpContext http,
        ClaimsPrincipal principal,
        [FromServices] IPeopleDirectory people,
        [FromServices] ReleaseChecker checker,
        [FromServices] UpgradeCoordinator coordinator,
        [FromServices] ServerBuildInfo build,
        [FromServices] UpdatesOptions options,
        CancellationToken cancellationToken)
    {
        http.Response.Headers.CacheControl = "no-store";
        return await IsOwnerAsync(people, principal, cancellationToken)
            ? EndpointResults.Ok(SystemVersionData.From(build, options, checker.Current, coordinator.Snapshot()))
            : UpgradeFailures.OwnerOnly.ToResult();
    }

    private static async Task<IResult> CheckAsync(
        HttpContext http,
        ClaimsPrincipal principal,
        [FromServices] IPeopleDirectory people,
        [FromServices] ReleaseChecker checker,
        [FromServices] UpgradeCoordinator coordinator,
        [FromServices] ServerBuildInfo build,
        [FromServices] UpdatesOptions options,
        CancellationToken cancellationToken)
    {
        http.Response.Headers.CacheControl = "no-store";
        if (!await IsOwnerAsync(people, principal, cancellationToken))
        {
            return UpgradeFailures.OwnerOnly.ToResult();
        }

        var snapshot = await checker.CheckAsync(isManual: true, cancellationToken);
        return EndpointResults.Ok(SystemVersionData.From(build, options, snapshot, coordinator.Snapshot()));
    }

    private static async Task<IResult> RequestUpgradeAsync(
        JsonBody<UpgradeRequestBody> body,
        ClaimsPrincipal principal,
        [FromServices] IPeopleDirectory people,
        [FromServices] ReleaseChecker checker,
        [FromServices] UpgradeCoordinator coordinator,
        [FromServices] ServerBuildInfo build,
        [FromServices] UpdatesOptions options,
        [FromServices] ILoggerFactory loggers,
        CancellationToken cancellationToken)
    {
        if (!await IsOwnerAsync(people, principal, cancellationToken))
        {
            return UpgradeFailures.OwnerOnly.ToResult();
        }

        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        if (!SemanticVersion.TryParse(request.Version, out var version))
        {
            return UpgradeFailures.VersionInvalid.ToResult();
        }

        if (options.UpdaterToken is null)
        {
            return UpgradeFailures.UpdaterNotConfigured.ToResult();
        }

        var user = SessionPrincipal.Read(principal);
        var isKnown = SystemVersionData.NewerThan(checker.Current, build.Version).Any(release => release.Parsed == version);
        var result = coordinator.RequestUpgrade(version, isKnown, new UpgradeRequester(user.PersonId, user.DisplayName));
        if (result.RequestId is not { } requestId)
        {
            return UpgradeFailures.Of(result.Outcome).ToResult();
        }

        // 升級會讓服務中斷一兩分鐘：留一筆 Warning，事後查得到是誰在什麼時候按的。
        UpgradeLog.UpgradeRequested(loggers.CreateLogger("PmTool.Api.Upgrades"), user.PersonId, build.Version.ToString(), version.ToString());
        return Results.Json(ApiEnvelope.Ok(new UpgradeAcceptedData(requestId)), statusCode: StatusCodes.Status202Accepted);
    }

    private static async Task<IResult> CancelUpgradeAsync(
        ClaimsPrincipal principal,
        [FromServices] IPeopleDirectory people,
        [FromServices] UpgradeCoordinator coordinator,
        CancellationToken cancellationToken)
    {
        if (!await IsOwnerAsync(people, principal, cancellationToken))
        {
            return UpgradeFailures.OwnerOnly.ToResult();
        }

        return coordinator.Cancel() == UpgradeCancelOutcome.AlreadyStarted
            ? UpgradeFailures.UpgradeAlreadyStarted.ToResult()
            : Results.NoContent();
    }

    private static async Task<bool> IsOwnerAsync(IPeopleDirectory people, ClaimsPrincipal principal, CancellationToken cancellationToken)
    {
        var user = SessionPrincipal.Read(principal);
        var found = await people.FindManyAsync(user.OrganizationId, [user.PersonId], cancellationToken);
        return found.TryGetValue(user.PersonId, out var person) && !person.IsDisabled && person.Role == OrganizationRole.Owner;
    }
}

internal static partial class UpgradeLog
{
    [LoggerMessage(Level = LogLevel.Warning, Message = "擁有者 {PersonId} 要求把伺服器從 {FromVersion} 升級到 {ToVersion}。")]
    public static partial void UpgradeRequested(ILogger logger, Guid personId, string fromVersion, string toVersion);

    [LoggerMessage(Level = LogLevel.Warning, Message = "更新程式的憑證驗證失敗（來源 {Source}）。")]
    public static partial void UpdaterAuthenticationFailed(ILogger logger, string source);
}
