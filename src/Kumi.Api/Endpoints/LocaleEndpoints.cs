using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Kumi.Api.Json;
using Kumi.Api.Security;
using Kumi.Identity;

namespace Kumi.Api.Endpoints;

/// <param name="Locale">
/// JSON null 是跟著瀏覽器（清掉偏好）；沒帶這個欄位是 <see cref="JsonValueKind.Undefined"/>，
/// 要和 null 分開，不然 <c>{}</c> 或拼錯欄位名會悄悄清掉偏好。
/// </param>
internal sealed record SetLocaleRequest(JsonElement Locale = default);

internal sealed record LocalePreferenceData(string? LocalePreference);

internal sealed record SetDefaultLocaleRequest(string? DefaultLocale);

internal sealed record OrganizationData(Guid OrganizationId, string Name, string TimeZone, string DefaultLocale)
{
    public static OrganizationData From(OrganizationProfile profile) =>
        new(profile.OrganizationId, profile.Name, profile.TimeZone, profile.DefaultLocale);
}

/// <summary>
/// 介面語系的設定與組織的基本資料（internal/HANDOFF-i18n-0.md）。都只能用 Cookie（沒有宣告權杖的範圍）：
/// 這是網頁的設定，不是給腳本用的。誰能改由身分模組判斷。
/// </summary>
internal static class LocaleEndpoints
{
    public static RouteGroupBuilder MapLocaleEndpoints(this RouteGroupBuilder v1)
    {
        v1.MapPut("/account/locale", SetPreferenceAsync).WithName("SetLocalePreference");
        v1.MapGet("/organization", GetOrganizationAsync).WithName("GetOrganization");
        v1.MapPut("/organization/default-locale", SetDefaultLocaleAsync).WithName("SetOrganizationDefaultLocale");
        return v1;
    }

    private static async Task<IResult> SetPreferenceAsync(
        JsonBody<SetLocaleRequest> body,
        ClaimsPrincipal principal,
        [FromServices] ILocaleSettings settings,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        // 沒帶欄位、或不是字串也不是 null：和不支援的值同一個錯，交給模組（空字串一定不支援）。
        var locale = request.Locale.ValueKind switch
        {
            JsonValueKind.Null => null,
            JsonValueKind.String => request.Locale.GetString(),
            _ => string.Empty,
        };
        var result = await settings.SetPersonPreferenceAsync(SessionPrincipal.Read(principal).ToActor(), locale, cancellationToken);
        return result.Failure is { } failure
            ? EndpointResults.Fail(failure)
            : EndpointResults.Ok(new LocalePreferenceData(locale));
    }

    private static async Task<IResult> GetOrganizationAsync(
        ClaimsPrincipal principal, [FromServices] ILocaleSettings settings, CancellationToken cancellationToken) =>
        Respond(await settings.GetOrganizationAsync(SessionPrincipal.Read(principal).ToActor(), cancellationToken));

    private static async Task<IResult> SetDefaultLocaleAsync(
        JsonBody<SetDefaultLocaleRequest> body,
        ClaimsPrincipal principal,
        [FromServices] ILocaleSettings settings,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        // 沒給或是 null：和不支援的值一樣的錯，交給模組（null 不是合法的預設語言）。
        return Respond(await settings.SetOrganizationDefaultLocaleAsync(
            SessionPrincipal.Read(principal).ToActor(), request.DefaultLocale ?? string.Empty, cancellationToken));
    }

    private static IResult Respond(Kumi.Abstractions.Result<OrganizationProfile> result) =>
        result.Failure is { } failure ? EndpointResults.Fail(failure) : EndpointResults.Ok(OrganizationData.From(result.Value));
}
