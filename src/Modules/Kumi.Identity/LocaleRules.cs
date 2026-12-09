using Kumi.Abstractions;
using Kumi.Identity.Persistence;

namespace Kumi.Identity;

/// <summary>從資料庫的列讀出語系。資料被手動改壞（不在清單裡）時當作沒設，不讓一個壞值拖垮每個請求。</summary>
internal static class LocaleRules
{
    public static string? PreferenceOf(PersonRow person) => Locales.IsSupported(person.Locale) ? person.Locale : null;

    public static string OrganizationLocaleOf(OrganizationRow organization) =>
        Locales.IsSupported(organization.DefaultLocale) ? organization.DefaultLocale : Locales.Source;
}
