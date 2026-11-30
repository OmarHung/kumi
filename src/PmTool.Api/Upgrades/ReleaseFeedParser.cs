using System.Globalization;
using System.Text.Json;

namespace PmTool.Api.Upgrades;

/// <summary>把 GitHub Releases API 的回應變成 <see cref="ReleaseInfo"/>。只收第 5.1 節說的正式版，其他的整筆略過。</summary>
internal static class ReleaseFeedParser
{
    public static FeedResult Parse(byte[] body, UpdatesOptions options)
    {
        using var document = JsonDocument.Parse(body);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
        {
            return FeedResult.Failure(UpgradeRules.CheckErrorInvalidResponse);
        }

        var releases = new Dictionary<SemanticVersion, ReleaseInfo>();
        foreach (var element in document.RootElement.EnumerateArray())
        {
            if (TryRead(element, options, out var release))
            {
                // 同一個版本有兩筆時留先出現的（GitHub 依建立時間，新的在前）。
                releases.TryAdd(release.Parsed, release);
            }
        }

        return FeedResult.Success([.. releases.Values.OrderByDescending(release => release.Parsed)]);
    }

    private static bool TryRead(JsonElement element, UpdatesOptions options, out ReleaseInfo release)
    {
        release = null!;
        if (element.ValueKind != JsonValueKind.Object
            || !IsFalse(element, "draft")
            || !IsFalse(element, "prerelease")
            || !SemanticVersion.TryParseTag(Text(element, "tag_name"), out var version)
            || !DateTimeOffset.TryParse(Text(element, "published_at"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var publishedAt))
        {
            return false;
        }

        var name = StripControls(Text(element, "name")) is { Length: > 0 } given ? Truncate(given, 200) : $"Kumi {version}";
        release = new ReleaseInfo(
            version.ToString(),
            name,
            Truncate(StripControls(Text(element, "body")), UpgradeRules.MaxNotesLength),
            publishedAt.ToUniversalTime(),
            LinkOf(Text(element, "html_url"), options, version));
        return true;
    }

    // 連結會出現在網頁上讓人點：回應是外面來的，只收 github.com 上這個 repo 底下的 https 連結，其他一律自己組。
    private static string LinkOf(string? candidate, UpdatesOptions options, SemanticVersion version) =>
        Uri.TryCreate(candidate, UriKind.Absolute, out var uri) && IsRepositoryLink(uri, options)
            ? uri.AbsoluteUri
            : $"{options.ReleasesPageUrl}/tag/v{version}";

    private static bool IsRepositoryLink(Uri uri, UpdatesOptions options) =>
        uri.Scheme == Uri.UriSchemeHttps
        && uri.UserInfo.Length == 0
        && uri.IsDefaultPort
        && string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase)
        && uri.AbsolutePath.StartsWith($"/{options.Repository}/", StringComparison.OrdinalIgnoreCase);

    // 說明與名稱會顯示在網頁上、也會進記錄：去掉 NUL 與其他 C0 控制字元，只留換行與定位字元；\r\n 先統一成 \n。
    private static string StripControls(string? text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return string.Empty;
        }

        var normalized = text.Replace("\r\n", "\n", StringComparison.Ordinal);
        return new string([.. normalized.Where(IsKept)]);
    }

    private static bool IsKept(char character) => character >= ' ' || character is '\n' or '\t';

    // 缺欄位或型別不對一律當作不是正式版：draft、prerelease 必須明確是 false。
    private static bool IsFalse(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.False;

    private static string? Text(JsonElement element, string property) =>
        element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    // 以字元為單位截，不切在代理對（surrogate pair）中間：切開的話後面轉成 UTF-8 會變成無效字元。
    private static string Truncate(string text, int maxLength)
    {
        if (text.Length <= maxLength)
        {
            return text;
        }

        var end = char.IsHighSurrogate(text[maxLength - 1]) ? maxLength - 1 : maxLength;
        return text[..end];
    }
}
