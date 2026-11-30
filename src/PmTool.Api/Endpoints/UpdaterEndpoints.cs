using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using PmTool.Api.Documents;
using PmTool.Api.RateLimiting;
using PmTool.Api.Responses;
using PmTool.Api.Security;
using PmTool.Api.Upgrades;

namespace PmTool.Api.Endpoints;

/// <summary>標在更新程式的端點上：只認機器憑證（<c>kup_…</c>），不認任何人的登入。端點清冊靠它分類。</summary>
internal sealed record UpdaterEndpoint;

/// <summary>
/// 主機更新程式的心跳（<c>scripts/ops/updater.sh</c>，internal/HANDOFF-server-upgrade.md 第 5.2 節）。
/// 憑證是設定裡的一把共用的機器憑證（<c>Updates:UpdaterToken</c>），不是任何人的身分：<see cref="AccessTokenHandler"/> 看到 <c>kup_</c> 一律當匿名，
/// 帶著它打其他端點是 401；這裡自己比對（固定時間），失敗算進自己的額度桶（<c>kup:</c>，和人的權杖、worker 的憑證分開）。
/// 沒設憑證時這個端點不存在（404），不洩漏「有沒有這個功能」以外的事。防偽標頭不適用：只認明確放進標頭的憑證。
/// </summary>
internal static class UpdaterEndpoints
{
    private const string FormMediaType = "application/x-www-form-urlencoded";

    public static IEndpointRouteBuilder MapUpdaterEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGroup($"{ApiRoutes.Prefix}/updater")
            .ExemptFromCsrfCheck()
            .WithMetadata(new UpdaterEndpoint())
            .MapPost("/heartbeat", HeartbeatAsync)
            .WithName("UpdaterHeartbeat");
        return app;
    }

    internal static string FailureSource(HttpContext context) =>
        "kup:" + ApiRateLimiting.AddressKeyOf(context.Connection.RemoteIpAddress);

    private static async Task<IResult> HeartbeatAsync(
        HttpContext http,
        [FromServices] UpdatesOptions options,
        [FromServices] UpgradeCoordinator coordinator,
        [FromServices] ServerBuildInfo build,
        [FromServices] BearerFailureLimiter failures,
        [FromServices] ILoggerFactory loggers,
        CancellationToken cancellationToken)
    {
        if (options.UpdaterToken is not { } expected)
        {
            return ApiFailure.NotFound.ToResult();
        }

        if (Authenticate(http, expected, failures, loggers) is { } rejected)
        {
            return rejected;
        }

        if (!MediaTypeHeaderValue.TryParse(http.Request.ContentType, out var mediaType)
            || !string.Equals(mediaType.MediaType.Value, FormMediaType, StringComparison.OrdinalIgnoreCase))
        {
            return ApiFailure.UnsupportedMediaType.ToResult();
        }

        var body = await Utf8BodyReader.ReadAsync(
            http.Request, UpgradeRules.MaxHeartbeatBodyBytes, TimeSpan.FromSeconds(ApiLimits.BodyReadTimeoutSeconds), cancellationToken);
        if (body.Failure is { } bodyFailure)
        {
            return bodyFailure.ToResult();
        }

        if (!UpdaterHeartbeatForm.TryParse(body.Text, out var heartbeat, out var badField))
        {
            return (ApiFailure.BadRequest with { Details = [new ApiErrorDetail("field.invalid", badField, "這個欄位的值不正確。")] }).ToResult();
        }

        var upgrade = coordinator.RecordHeartbeat(heartbeat);
        return Results.Text(ReplyText(build, upgrade), "text/plain", Encoding.UTF8);
    }

    // 回 null 是通過；否則是已經決定好的失敗回應（429 或 401）。
    private static IResult? Authenticate(HttpContext http, string expected, BearerFailureLimiter failures, ILoggerFactory loggers)
    {
        var secret = AccessTokenAuthentication.TryReadSecret(http.Request);
        var source = FailureSource(http);
        if (secret is not null && failures.IsBlocked(source, out var retryAfter))
        {
            http.Response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);
            return ApiFailure.RateLimited.ToResult();
        }

        // 固定時間比對：不讓回應時間洩漏猜對了幾個字元。長度不同時 FixedTimeEquals 直接回 false（長度本身不是祕密：格式固定）。
        if (secret is not null && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(expected)))
        {
            return null;
        }

        if (secret is not null)
        {
            failures.RecordFailure(source);
            UpgradeLog.UpdaterAuthenticationFailed(loggers.CreateLogger("PmTool.Api.Upgrades"), source);
        }

        http.Response.Headers.WWWAuthenticate = "Bearer";
        return ApiFailure.AuthRequired.ToResult();
    }

    private static string ReplyText(ServerBuildInfo build, PendingUpgrade? upgrade)
    {
        var lines = new List<string> { $"serverVersion={build.Version}" };
        if (upgrade is null)
        {
            lines.Add("action=none");
        }
        else
        {
            lines.Add("action=upgrade");
            lines.Add($"request={upgrade.RequestId:D}");
            lines.Add($"version={upgrade.Version}");
        }

        return string.Join('\n', lines) + "\n";
    }
}
