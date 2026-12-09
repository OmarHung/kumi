using System.Globalization;
using Microsoft.Net.Http.Headers;
using Kumi.Abstractions;
using Kumi.Api.Security;

namespace Kumi.Api.Hosting;

/// <summary>
/// 這個請求用的介面語系。放在 <see cref="HttpContext.Features"/> 裡：排在 <c>UseRequestLocale</c> 之前的中介層
/// （例如 <c>UseEnvelopeErrorResponses</c>）在 <c>await next()</c> 之後讀不到子流程改的 <c>CurrentUICulture</c>，
/// 要從這裡讀（階段 2 把訊息搬進語系檔時用）。
/// </summary>
internal interface IRequestLocaleFeature
{
    /// <summary><see cref="Locales.All"/> 裡的一個。</summary>
    string Locale { get; }
}

internal sealed record RequestLocaleFeature(string Locale) : IRequestLocaleFeature;

/// <summary>
/// 決定請求的語系並設 <c>CurrentUICulture</c>：登入的人是「個人偏好 → Accept-Language → 組織的預設」，
/// 沒登入的是「Accept-Language → 原文」。只設 UI 文化、不設 <c>CurrentCulture</c>：數字與日期的格式照舊（不變的文化特性），
/// 只有訊息依語系。回應帶 <c>Content-Language</c>，<c>/v1/</c> 的回應再加 <c>Vary: Accept-Language</c>
/// （同一個網址依請求標頭給不同的文字，快取要分開）。
/// </summary>
internal static class RequestLocale
{
    private static readonly PathString ApiPrefix = "/v1";

    public static IApplicationBuilder UseRequestLocale(this IApplicationBuilder app) =>
        app.Use(InvokeAsync);

    /// <summary>
    /// 偏好不在清單裡（資料庫被手動改壞）、組織的預設不在清單裡，都當作沒設，不讓壞值拖垮請求。
    /// </summary>
    public static string Resolve(HttpContext context)
    {
        var user = SessionPrincipal.TryRead(context.User);
        var fromBrowser = Locales.FromAcceptLanguage(context.Request.Headers.AcceptLanguage.ToString());
        if (user is null)
        {
            return fromBrowser ?? Locales.Source;
        }

        if (Locales.IsSupported(user.LocalePreference))
        {
            return user.LocalePreference!;
        }

        if (fromBrowser is not null)
        {
            return fromBrowser;
        }

        return Locales.IsSupported(user.OrganizationLocale) ? user.OrganizationLocale : Locales.Source;
    }

    internal static async Task InvokeAsync(HttpContext context, RequestDelegate next)
    {
        var locale = Resolve(context);
        context.Features.Set<IRequestLocaleFeature>(new RequestLocaleFeature(locale));

        // 回應在開始送出時才寫標頭：例外處理會清掉先寫的標頭。
        context.Response.OnStarting(
            static state =>
            {
                var (httpContext, language) = ((HttpContext, string))state;
                var headers = httpContext.Response.Headers;
                if (!headers.ContainsKey(HeaderNames.ContentLanguage))
                {
                    headers.ContentLanguage = language;
                }

                if (httpContext.Request.Path.StartsWithSegments(ApiPrefix, StringComparison.OrdinalIgnoreCase))
                {
                    headers.Append(HeaderNames.Vary, HeaderNames.AcceptLanguage);
                }

                return Task.CompletedTask;
            },
            (context, locale));

        var previous = CultureInfo.CurrentUICulture;
        CultureInfo.CurrentUICulture = Locales.CultureOf(locale);
        try
        {
            await next(context);
        }
        finally
        {
            CultureInfo.CurrentUICulture = previous;
        }
    }
}
