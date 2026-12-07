using Kumi.Abstractions;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Ai.Actions.Sites;

/// <summary>檢查過、整理好的一個動作，和它在卡片上的一步。</summary>
internal sealed record PlannedSiteChange(SiteChange Change, ActionStep Step);

/// <summary>一個動作指的網站：既有的（<see cref="Detail"/>），或這份建議前面 create 的（<see cref="Detail"/> 是 null，沒辦法查現況）。</summary>
internal sealed record SiteTarget(string Key, long? Number, string? RefName, string Name, SiteDetail? Detail)
{
    public string Display => Number is { } n ? $"網站 #{n}「{Name}」" : $"網站「{Name}」";
}

/// <summary>
/// 照使用者的權限與現況檢查網站建議的每一個動作（internal/HANDOFF-sites-2.md 2.2），產生卡片上的步驟。
/// 只擋「現在就知道會失敗」的事，讓模型一次修好；套用時知識庫模組照使用者的權限再檢查一次。
/// 同一份建議前面的動作會影響後面的檢查（剛建立的網站、剛封存的網站、剛連上的連結），所以每一步都在模擬的現況上檢查。
/// 每個問題一個細項，路徑 <c>changes[2].projectKey</c>；權限問題的細項代碼是 <see cref="AiErrorCodes.Forbidden"/>。
/// </summary>
internal sealed partial class SitePlanner(SiteLookup lookup)
{
    private readonly Dictionary<string, SiteTarget> _refs = new(StringComparer.Ordinal);
    private readonly Dictionary<string, bool> _archived = new(StringComparer.Ordinal);
    private readonly Dictionary<string, bool> _links = new(StringComparer.Ordinal);
    private readonly HashSet<string> _descriptionChanged = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> _takenNames = new(StringComparer.Ordinal);

    public List<FailureDetail> Issues { get; } = [];

    public bool HasForbidden => Issues.Any(issue => issue.Code == AiErrorCodes.Forbidden);

    public Task<PlannedSiteChange?> PlanAsync(SiteChange change, int index, CancellationToken cancellationToken) => change.Action switch
    {
        SiteActions.Create => CreateAsync(change, index, cancellationToken),
        SiteActions.Update => UpdateAsync(change, index, cancellationToken),
        SiteActions.Archive or SiteActions.Unarchive => ArchiveAsync(change, index, cancellationToken),
        SiteActions.LinkProject or SiteActions.UnlinkProject => LinkProjectAsync(change, index, cancellationToken),
        _ => LinkItemAsync(change, index, cancellationToken),
    };

    private void Issue(int index, string field, string message) =>
        Issues.Add(new FailureDetail(AiErrorCodes.FieldInvalid, Path(index, field), message));

    private void Forbid(int index, string field, string message) =>
        Issues.Add(new FailureDetail(AiErrorCodes.Forbidden, Path(index, field), message));

    private static string Path(int index, string field) => field.Length == 0 ? $"changes[{index}]" : $"changes[{index}].{field}";

    private static PlannedSiteChange Planned(SiteChange change, ActionStep step) => new(change, step);

    private static ActionStep Step(string label, string target, string? before = null, string? after = null, string? note = null, string? link = null) =>
        new(label, target, before, after, note, ActionTextFormat.Markdown) { Link = link };

    private static string SiteLink(SiteTarget target) => target.Number is { } n ? $"/sites/{n}" : string.Empty;

    private static string? LinkOrNull(SiteTarget target) => target.Number is null ? null : SiteLink(target);

    /// <summary>找到這個動作的網站；找不到（或 siteRef 沒對上）都記好問題了，呼叫的人只要看是不是 null。</summary>
    private async Task<SiteTarget?> TargetAsync(SiteChange change, int index, CancellationToken cancellationToken)
    {
        if (change.SiteRef is { } reference)
        {
            if (_refs.TryGetValue(reference, out var made))
            {
                return made;
            }

            Issue(index, "siteRef", $"siteRef「{reference}」要指前面某個 create 的 ref；前面沒有這個 ref。");
            return null;
        }

        var number = change.Site!.Value;
        var detail = await lookup.SiteAsync(number, cancellationToken);
        if (detail is null)
        {
            Issue(index, "site", $"找不到網站 #{number}：它不存在，或你看不到。用 list_sites 確認編號。");
            return null;
        }

        return new SiteTarget($"n:{number}", number, null, detail.Site.Name, detail);
    }

    private bool IsArchived(SiteTarget target) =>
        _archived.TryGetValue(target.Key, out var archived) ? archived : target.Detail?.Site.ArchivedAt is not null;

    /// <summary>封存的網站只能取消封存與取消連結。</summary>
    private bool RequireActive(SiteTarget target, int index, string what)
    {
        if (!IsArchived(target))
        {
            return true;
        }

        Issue(index, target.Number is null ? "siteRef" : "site", $"{target.Display}已經封存，不能{what}；封存的網站只能取消封存或取消連結。");
        return false;
    }

    /// <summary>同名（不分大小寫，含封存的、含這份建議前面建立或改名的）是錯的；<paramref name="selfKey"/> 是改名的那個網站自己。</summary>
    private async Task<bool> NameIsFreeAsync(string name, string? selfKey, int index, CancellationToken cancellationToken)
    {
        var lower = name.ToLowerInvariant();
        if (_takenNames.TryGetValue(lower, out var owner))
        {
            if (owner == selfKey)
            {
                return true;
            }

            Issue(index, "name", $"這份建議裡已經有網站叫「{name}」；網站名稱在組織裡不能重複（不分大小寫）。");
            return false;
        }

        var names = await lookup.NamesAsync(cancellationToken);
        if (names.TryGetValue(lower, out var number) && $"n:{number}" != selfKey)
        {
            Issue(index, "name", $"組織裡已經有網站叫「{name}」（#{number}，含封存的）；網站名稱不能重複（不分大小寫）。要改那一個請用 update。");
            return false;
        }

        return true;
    }

    private void TakeName(string name, string key)
    {
        foreach (var entry in _takenNames.Where(e => e.Value == key).ToList())
        {
            _takenNames.Remove(entry.Key);
        }

        _takenNames[name.ToLowerInvariant()] = key;
    }
}
