using Kumi.Abstractions;
using Kumi.Knowledge.Common;

namespace Kumi.Knowledge.Sites;

/// <summary>檢查過的網站內容；沒給的欄位維持沒給。名稱已去掉頭尾空白，網址與說明是 null 表示沒有。</summary>
internal sealed record CheckedSite(Optional<string> Name, Optional<string?> Url, Optional<string?> Description);

/// <summary>
/// 網站的輸入檢查：名稱、網址、說明的問題一次回齊。名稱重用知識庫的名稱檢查；
/// 說明的字元與私鑰判斷和專案說明、知識庫頁面同一套（<see cref="SecretText"/>）。
/// </summary>
internal static class SiteChecks
{
    public static Result<CheckedSite> CheckNew(NewSite site) =>
        Check(new SitePatch { Name = site.Name, Url = site.Url, Description = site.Description });

    public static Result<CheckedSite> Check(SitePatch patch)
    {
        var problems = new List<FailureDetail>();
        var name = CheckOptional(patch.Name, CheckName, problems);
        var url = CheckOptional(patch.Url, CheckUrl, problems);
        var description = CheckOptional(patch.Description, CheckDescription, problems);
        return problems.Count > 0 ? KnowledgeFailures.Invalid(problems) : new CheckedSite(name, url, description);
    }

    /// <summary>沒給的欄位不檢查、維持沒給；有問題的把細項收進 <paramref name="problems"/>。</summary>
    private static Optional<T> CheckOptional<T>(Optional<T> input, Func<T, Result<T>> check, List<FailureDetail> problems)
    {
        if (!input.HasValue)
        {
            return default;
        }

        var result = check(input.Value);
        if (result.Failure is { } failure)
        {
            problems.AddRange(failure.Details);
            return default;
        }

        return result.Value;
    }

    public static Result<string> CheckName(string? name) =>
        KnowledgeText.CheckName(
            name,
            SiteRules.MaxNameLength,
            "name",
            KnowledgeErrorCodes.SiteNameRequired,
            KnowledgeErrorCodes.SiteNameTooLong,
            "名稱");

    /// <summary>null 或空白是沒有；其他存去掉頭尾空白後的原文，不做正規化。</summary>
    public static Result<string?> CheckUrl(string? url)
    {
        var trimmed = url?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return (string?)null;
        }

        return IsValidUrl(trimmed)
            ? trimmed
            : KnowledgeFailures.Invalid(
                KnowledgeErrorCodes.SiteUrlInvalid,
                "url",
                $"網址要是 http 或 https 開頭、有主機名稱的完整網址，不能有空白、控制字元或帳號密碼，最多 {SiteRules.MaxUrlLength} 個字。");
    }

    /// <summary>null 或整段空白是沒有；其他換行統一成 \n 後照原樣存（縮排與頭尾的換行都是內容）。</summary>
    public static Result<string?> CheckDescription(string? description)
    {
        var normalized = KnowledgeText.NormalizeLineBreaks(description);
        if (string.IsNullOrWhiteSpace(normalized))
        {
            return (string?)null;
        }

        if (normalized.Length > SiteRules.MaxDescriptionLength)
        {
            return KnowledgeFailures.Invalid(
                KnowledgeErrorCodes.SiteDescriptionTooLong,
                "description",
                $"說明最多 {SiteRules.MaxDescriptionLength} 個字，現在有 {normalized.Length} 個字。");
        }

        if (KnowledgeText.HasForbiddenCharacters(normalized, allowLineBreaks: true))
        {
            return KnowledgeFailures.Invalid(
                KnowledgeErrorCodes.SiteDescriptionInvalid, "description", "說明不能有 NUL、換行與 Tab 以外的控制字元，或無效的字元。");
        }

        return SecretText.ContainsSecret(normalized)
            ? KnowledgeFailures.Invalid(KnowledgeErrorCodes.SiteDescriptionSecret, "description", "說明裡有私鑰或存取權杖。密碼請放在密碼管理器，說明只寫它的項目名稱。")
            : normalized;
    }

    private static bool IsValidUrl(string url)
    {
        if (url.Length > SiteRules.MaxUrlLength
            || KnowledgeText.HasForbiddenCharacters(url, allowLineBreaks: false)
            || KnowledgeText.HasUnsafeNameCharacters(url)
            || url.Any(char.IsWhiteSpace))
        {
            return false;
        }

        return Uri.TryCreate(url, UriKind.Absolute, out var uri)
            && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
            && !string.IsNullOrEmpty(uri.Host)
            && uri.UserInfo.Length == 0;
    }

    /// <summary>清單的條件：搜尋去掉頭尾空白後最多 100 字、沒有控制字元，limit 在範圍內。</summary>
    public static Result<(string? Search, int Limit)> CheckQuery(SiteQuery query)
    {
        var problems = new List<FailureDetail>();
        var search = query.Search?.Trim();
        if (search is { Length: > SiteRules.MaxSearchLength })
        {
            problems.Add(new FailureDetail(KnowledgeErrorCodes.QueryInvalid, "q", $"搜尋最多 {SiteRules.MaxSearchLength} 個字。"));
        }
        else if (search is not null && KnowledgeText.HasForbiddenCharacters(search, allowLineBreaks: false))
        {
            problems.Add(new FailureDetail(KnowledgeErrorCodes.QueryInvalid, "q", "搜尋不能有控制字元。"));
        }

        if (query.Limit is < 1 or > SiteRules.MaxListLimit)
        {
            problems.Add(new FailureDetail(KnowledgeErrorCodes.QueryInvalid, "limit", $"limit 要在 1 到 {SiteRules.MaxListLimit} 之間。"));
        }

        return problems.Count > 0
            ? KnowledgeFailures.Invalid(problems)
            : (string.IsNullOrEmpty(search) ? null : search, query.Limit);
    }
}
