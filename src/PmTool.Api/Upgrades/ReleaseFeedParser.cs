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
            || !DateTimeOffset.TryParse(Text(element, "published_at"), CultureInfo.InvariantCulture, DateTimeStyles.None, out var publishedAt))
        {
            return false;
        }

        var name = Text(element, "name") is { Length: > 0 } given ? Truncate(given, 200) : $"Kumi {version}";
        release = new ReleaseInfo(
            version.ToString(),
            name,
            Truncate(Text(element, "body") ?? string.Empty, UpgradeRules.MaxNotesLength),
            publishedAt.ToUniversalTime(),
            LinkOf(Text(element, "html_url"), options, version));
        return true;
    }

    // 連結會出現在網頁上讓人點：只收 https，否則用 repo 加標籤自己組。
    private static string LinkOf(string? candidate, UpdatesOptions options, SemanticVersion version) =>
        Uri.TryCreate(candidate, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && uri.UserInfo.Length == 0
            ? uri.AbsoluteUri
            : $"{options.ReleasesPageUrl}/tag/v{version}";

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
