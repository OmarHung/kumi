using Kumi.Abstractions;

namespace Kumi.Identity;

/// <summary>
/// 介面語系的設定：個人的偏好與組織的預設值（internal/HANDOFF-i18n-0.md）。
/// 實際用哪一種語系是「個人偏好 → 瀏覽器 → 組織的預設」，順序由請求的中介層與網頁決定。
/// </summary>
public interface ILocaleSettings
{
    /// <summary>
    /// 設定自己的語言偏好；null 是跟著瀏覽器。不支援的語系是 <see cref="IdentityErrorCodes.LocaleUnsupported"/>（細項路徑 <c>locale</c>）。
    /// 成功後清掉這個帳號的工作階段快取，下一個請求就讀得到新的偏好。
    /// </summary>
    Task<Result<Unit>> SetPersonPreferenceAsync(Actor actor, string? locale, CancellationToken cancellationToken);

    /// <summary>組織的基本資料（任何有效的組織成員都讀得到）；組織不存在是 <see cref="IdentityErrorCodes.NotFound"/>。</summary>
    Task<Result<OrganizationProfile>> GetOrganizationAsync(Actor actor, CancellationToken cancellationToken);

    /// <summary>
    /// 改組織的預設語言：只有組織管理員（擁有者、管理員），其他人是 <see cref="IdentityErrorCodes.Forbidden"/>；
    /// 不支援的語系是 <see cref="IdentityErrorCodes.LocaleUnsupported"/>（細項路徑 <c>defaultLocale</c>）。
    /// 呼叫者自己的工作階段快取馬上清掉；別的帳號的最多 30 秒後才看到新值（工作階段快取的期間，可以接受）。
    /// </summary>
    Task<Result<OrganizationProfile>> SetOrganizationDefaultLocaleAsync(Actor actor, string locale, CancellationToken cancellationToken);

    /// <summary>
    /// 背景工作（信件、通知）替一個人決定語系：個人偏好 ?? 組織的預設；這個人不在這個組織（或沒有這個人）時是組織的預設，
    /// 組織也不存在時是 <see cref="Locales.Source"/>。
    /// </summary>
    Task<string> ResolveForPersonAsync(Guid organizationId, Guid personId, CancellationToken cancellationToken);
}
