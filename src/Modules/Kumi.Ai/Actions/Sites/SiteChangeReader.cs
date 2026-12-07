using System.Text.Json;
using System.Text.RegularExpressions;
using Kumi.Abstractions;
using Kumi.Ai.Actions.People;
using Kumi.Knowledge;

namespace Kumi.Ai.Actions.Sites;

/// <summary>
/// 把工具收到的參數物件讀成 <see cref="SiteChange"/>：只看形狀（型別、必填、不認得的屬性、字元、長度、網址格式、說明裡的機密），
/// 牽涉現況（網站、專案、項目、權限、同名）的檢查在 <see cref="SitePlanner"/>。每個問題一個細項，一次回齊。
/// </summary>
internal static partial class SiteChangeReader
{
    public static IReadOnlyList<SiteChange?> Read(JsonElement payload, List<FailureDetail> issues)
    {
        if (payload.ValueKind != JsonValueKind.Object)
        {
            issues.Add(PayloadJson.Issue("", "參數要是物件，裡面有 changes 陣列。"));
            return [];
        }

        var changes = PayloadJson.Changes(payload, issues);
        if (changes is null)
        {
            return [];
        }

        var result = new List<SiteChange?>(changes.Count);
        for (var i = 0; i < changes.Count; i++)
        {
            result.Add(ReadOne(changes[i], $"changes[{i}]", issues));
        }

        return result;
    }

    private static SiteChange? ReadOne(JsonElement element, string path, List<FailureDetail> issues)
    {
        if (element.ValueKind != JsonValueKind.Object)
        {
            issues.Add(PayloadJson.Issue(path, "這一項要是物件。"));
            return null;
        }

        var action = element.TryGetProperty("action", out var a) && a.ValueKind == JsonValueKind.String ? a.GetString() : null;
        if (action is null || !SiteActions.Properties.TryGetValue(action, out var allowed))
        {
            issues.Add(PayloadJson.Issue($"{path}.action", $"action 要是 {string.Join("、", SiteActions.Properties.Keys)} 其中之一。"));
            return null;
        }

        var before = issues.Count;
        PayloadJson.Unknown(element, allowed, path, issues, $"{action} 只收 {string.Join("、", allowed.Where(n => n != "action"))}。");
        var change = new SiteChange(action)
        {
            Site = Integer(element, "site", path, issues),
            SiteRef = Ref(element, "siteRef", path, issues),
            Ref = Ref(element, "ref", path, issues),
            Name = Name(element, path, issues, required: action == SiteActions.Create),
            Url = Url(element, path, issues),
            Description = Description(element, path, issues),
            DescriptionRevision = Integer(element, "descriptionRevision", path, issues),
            ProjectKey = PayloadJson.Text(element, "projectKey", path, issues, required: action is SiteActions.LinkProject or SiteActions.UnlinkProject),
            ItemKey = PayloadJson.Text(element, "itemKey", path, issues, required: action is SiteActions.LinkItem or SiteActions.UnlinkItem),
        };

        if (action != SiteActions.Create)
        {
            CheckTarget(change, path, issues);
        }

        if (action == SiteActions.Update && change.Name is null && change.Url is null && change.Description is null && issues.Count == before)
        {
            issues.Add(PayloadJson.Issue(path, "update 至少要給 name、url、description 其中一個。"));
        }

        return issues.Count == before ? change : null;
    }

    private static void CheckTarget(SiteChange change, string path, List<FailureDetail> issues)
    {
        if ((change.Site is null) == (change.SiteRef is null))
        {
            issues.Add(PayloadJson.Issue(path, $"{change.Action} 要在 site（既有網站的編號）與 siteRef（前面 create 的 ref）之中給剛好一個。"));
        }
    }

    private static string? Name(JsonElement element, string path, List<FailureDetail> issues, bool required)
    {
        var name = PayloadJson.Text(element, "name", path, issues, required);
        if (name is null)
        {
            return null;
        }

        if (name.Length > SiteRules.MaxNameLength)
        {
            issues.Add(PayloadJson.Issue($"{path}.name", $"名稱最多 {SiteRules.MaxNameLength} 個字，現在有 {name.Length} 個字。"));
        }
        else if (name.Length == 0)
        {
            issues.Add(PayloadJson.Issue($"{path}.name", "名稱不能是空的。"));
        }
        else if (PayloadJson.HasInvisibleCharacters(name))
        {
            issues.Add(PayloadJson.Issue($"{path}.name", "名稱不能含有看不見的字元。"));
        }

        return name;
    }

    /// <summary>空字串是「清掉」（只有 update 有意義；create 時當作沒給）。</summary>
    private static string? Url(JsonElement element, string path, List<FailureDetail> issues)
    {
        var url = PayloadJson.Text(element, "url", path, issues);
        if (!string.IsNullOrEmpty(url) && !IsValidUrl(url))
        {
            issues.Add(PayloadJson.Issue(
                $"{path}.url", $"網址要是 http 或 https 開頭、有主機名稱的完整網址，不能有空白、控制字元或帳號密碼，最多 {SiteRules.MaxUrlLength} 個字。"));
        }

        return url;
    }

    private static string? Description(JsonElement element, string path, List<FailureDetail> issues)
    {
        var at = $"{path}.description";
        if (!element.TryGetProperty("description", out var value) || value.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        if (value.ValueKind != JsonValueKind.String)
        {
            issues.Add(PayloadJson.Issue(at, "description 要是字串。"));
            return null;
        }

        var text = value.GetString()!.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n');
        if (text.Length > SiteRules.MaxDescriptionLength)
        {
            issues.Add(PayloadJson.Issue(at, $"說明最多 {SiteRules.MaxDescriptionLength} 個字，現在有 {text.Length} 個字。"));
        }
        else if (text.Any(c => char.IsControl(c) && c is not ('\n' or '\t')))
        {
            issues.Add(PayloadJson.Issue(at, "說明不能有 NUL、換行與 Tab 以外的控制字元。"));
        }
        else if (SecretText.ContainsSecret(text))
        {
            issues.Add(PayloadJson.Issue(at, "說明裡有私鑰或看得出格式的金鑰、權杖。密碼與金鑰請放在密碼管理器，說明只寫它的項目名稱。"));
        }

        return string.IsNullOrWhiteSpace(text) ? string.Empty : text;
    }

    private static long? Integer(JsonElement element, string name, string path, List<FailureDetail> issues)
    {
        if (!element.TryGetProperty(name, out var value) || value.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number) && number >= 0)
        {
            return number;
        }

        issues.Add(PayloadJson.Issue($"{path}.{name}", $"{name} 要是 0 以上的整數。"));
        return null;
    }

    private static string? Ref(JsonElement element, string name, string path, List<FailureDetail> issues)
    {
        var text = PayloadJson.Text(element, name, path, issues);
        if (text is not null && !RefPattern().IsMatch(text))
        {
            issues.Add(PayloadJson.Issue($"{path}.{name}", $"{name} 只能用小寫英文字母、數字、底線與連字號，1 到 20 個字。"));
        }

        return text;
    }

    private static bool IsValidUrl(string url) =>
        url.Length <= SiteRules.MaxUrlLength
        && !url.Any(c => char.IsControl(c) || char.IsWhiteSpace(c))
        && !PayloadJson.HasInvisibleCharacters(url)
        && Uri.TryCreate(url, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
        && !string.IsNullOrEmpty(uri.Host)
        && uri.UserInfo.Length == 0;

    [GeneratedRegex("^[a-z0-9_-]{1,20}$", RegexOptions.CultureInvariant)]
    private static partial Regex RefPattern();
}
