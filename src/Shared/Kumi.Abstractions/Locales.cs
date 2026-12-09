using System.Globalization;

namespace Kumi.Abstractions;

/// <summary>
/// 支援的介面語系：唯一的清單。代碼與對應規則要和網頁的 <c>web/src/i18n/locales.ts</c>（<c>LOCALES</c>、<c>matchLocale</c>）一致，
/// 兩邊各有測試釘住同一份（internal/HANDOFF-i18n-0.md）。
/// </summary>
public static class Locales
{
    /// <summary>原文的語系：程式裡寫的字就是繁中，其他語系是翻譯。</summary>
    public const string Source = "zh-Hant";

    /// <summary>一個請求最多看這麼多項 Accept-Language，免得惡意的超長標頭拖慢每個請求。</summary>
    private const int MaxAcceptLanguageEntries = 32;

    private static readonly string[] Supported = [Source, "zh-Hans", "en", "ja", "ko", "fr", "de", "es"];

    private static readonly HashSet<string> TraditionalRegions = new(StringComparer.Ordinal) { "tw", "hk", "mo" };

    /// <summary>依選單的順序，和網頁的 LOCALES 一致。</summary>
    public static IReadOnlyList<string> All => Supported;

    /// <summary>只認清單裡的八個，大小寫要完全一致。</summary>
    public static bool IsSupported(string? locale) => locale is not null && Array.IndexOf(Supported, locale) >= 0;

    /// <summary>
    /// 把 BCP 47 的標籤對到支援的語系，對不上是 null。中文先看文字（Hant／Hans），再看地區
    /// （台灣、香港、澳門是繁體，其他地區是簡體），只寫 zh 的算原文（繁中）；其他語言看主要的語言碼。
    /// </summary>
    public static string? Match(string? tag)
    {
        if (tag is null)
        {
            return null;
        }

        var parts = tag.Trim().Replace('_', '-').ToLowerInvariant()
            .Split('-', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0)
        {
            return null;
        }

        var language = parts[0];
        if (language == "zh")
        {
            return MatchChinese(parts[1..]);
        }

        return Supported.FirstOrDefault(code => code == language);
    }

    /// <summary>
    /// 依 q 由大到小、同 q 照出現的順序，第一個對得上的語系。q=0（明確不要）與壞掉的項目跳過；都對不上是 null。
    /// </summary>
    public static string? FromAcceptLanguage(string? header)
    {
        if (string.IsNullOrWhiteSpace(header))
        {
            return null;
        }

        return header.Split(',', MaxAcceptLanguageEntries + 1)
            .Take(MaxAcceptLanguageEntries)
            .Select((entry, index) => (Entry: ParseEntry(entry), Index: index))
            .Where(item => item.Entry is not null)
            .OrderByDescending(item => item.Entry!.Value.Quality)
            .ThenBy(item => item.Index)
            .Select(item => Match(item.Entry!.Value.Tag))
            .FirstOrDefault(locale => locale is not null);
    }

    /// <summary>
    /// 支援的語系才收，其他丟 <see cref="ArgumentException"/>。只設 CurrentUICulture 用，不影響數字與日期的格式。
    /// 環境沒有那個文化特性（InvariantGlobalization、沒有 ICU）時退回不變的文化特性，不讓每個請求都 500。
    /// </summary>
    public static CultureInfo CultureOf(string locale)
    {
        if (!IsSupported(locale))
        {
            throw new ArgumentException($"不支援的語系：{locale}", nameof(locale));
        }

        try
        {
            return CultureInfo.GetCultureInfo(locale);
        }
        catch (CultureNotFoundException)
        {
            return CultureInfo.InvariantCulture;
        }
    }

    private static string MatchChinese(string[] subtags)
    {
        if (subtags.Contains("hant"))
        {
            return "zh-Hant";
        }

        if (subtags.Contains("hans"))
        {
            return "zh-Hans";
        }

        var region = subtags.FirstOrDefault(subtag => subtag.Length == 2);
        if (region is null)
        {
            return "zh-Hant";
        }

        return TraditionalRegions.Contains(region) ? "zh-Hant" : "zh-Hans";
    }

    private static (string Tag, double Quality)? ParseEntry(string entry)
    {
        var segments = entry.Split(';', StringSplitOptions.TrimEntries);
        var tag = segments[0];
        if (tag.Length == 0)
        {
            return null;
        }

        var quality = 1.0;
        foreach (var parameter in segments.Skip(1))
        {
            if (!parameter.StartsWith("q=", StringComparison.OrdinalIgnoreCase))
            {
                continue;
            }

            if (!double.TryParse(parameter[2..], NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out quality)
                || quality is < 0 or > 1)
            {
                return null;
            }
        }

        return quality == 0 ? null : (tag, quality);
    }
}
