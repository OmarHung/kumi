using Kumi.Knowledge;

namespace Kumi.Ai.Actions.Sites;

internal sealed partial class SitePlanner
{
    private async Task<PlannedSiteChange?> CreateAsync(SiteChange change, int index, CancellationToken cancellationToken)
    {
        var name = change.Name!;
        var before = Issues.Count;
        if (change.Ref is { } reference && _refs.ContainsKey(reference))
        {
            Issue(index, "ref", $"ref「{reference}」在這份建議裡用過了，每個 create 要不同的 ref。");
        }

        await NameIsFreeAsync(name, null, index, cancellationToken);
        if (Issues.Count > before)
        {
            return null;
        }

        var key = $"r:{change.Ref ?? $"#{index}"}";
        var target = new SiteTarget(key, null, change.Ref, name, null);
        if (change.Ref is { } made)
        {
            _refs[made] = target;
        }

        TakeName(name, key);
        var url = string.IsNullOrEmpty(change.Url) ? null : change.Url;
        var description = string.IsNullOrEmpty(change.Description) ? null : change.Description;
        var note = url is null ? null : $"主要網址：{url}";
        return Planned(
            change with { Url = url, Description = description },
            Step("建立網站", $"「{name}」", after: description, note: note));
    }

    private async Task<PlannedSiteChange?> UpdateAsync(SiteChange change, int index, CancellationToken cancellationToken)
    {
        if (await TargetAsync(change, index, cancellationToken) is not { } target)
        {
            return null;
        }

        var before = Issues.Count;
        if (!RequireActive(target, index, "修改"))
        {
            return null;
        }

        if (change.Name is { } name && !string.Equals(name, target.Name, StringComparison.Ordinal))
        {
            await NameIsFreeAsync(name, target.Key, index, cancellationToken);
        }

        CheckRevision(change, target, index);
        if (Issues.Count > before)
        {
            return null;
        }

        if (change.Name is { } renamed)
        {
            TakeName(renamed, target.Key);
        }

        var resolved = change with { SiteRefName = ReferenceName(target) };
        return Planned(resolved, UpdateCard(change, target));
    }

    private static string? ReferenceName(SiteTarget target) => target.Number is null ? target.Name : null;

    /// <summary>改既有網站的說明要帶讀到的版本，而且要等於現在的；這份建議裡同一個網站的說明只能改一次（第二次的版本一定對不上）。</summary>
    private void CheckRevision(SiteChange change, SiteTarget target, int index)
    {
        if (change.Description is null)
        {
            return;
        }

        if (!_descriptionChanged.Add(target.Key))
        {
            Issue(index, "description", $"{target.Display}的說明在這份建議裡已經改過了，同一份建議只能改一次；請把兩次的改動併成一次。");
            return;
        }

        if (target.Detail is not { } detail)
        {
            return;
        }

        // 助理讀到的說明只有前這麼多字（get_site 截斷用同一個常數）：看不到全文就整份取代，會把沒讀到的部分蓋掉。
        if (detail.Description?.Length > AiRules.MaxEditableProjectDescriptionLength)
        {
            Issue(index, "description", $"{target.Display}的說明有 {detail.Description.Length} 個字，超過 {AiRules.MaxEditableProjectDescriptionLength} 字，讀不到全文，不能提改說明。請使用者在網站頁自己改。");
            return;
        }

        if (change.DescriptionRevision is not { } revision)
        {
            Issue(index, "descriptionRevision", $"改既有網站的說明要帶 descriptionRevision（用 get_site 讀到的，現在是 {detail.DescriptionRevision}）。");
        }
        else if (revision != detail.DescriptionRevision)
        {
            Issue(index, "descriptionRevision", $"{target.Display}的說明在你讀了之後被改過（現在的版本是 {detail.DescriptionRevision}，你帶的是 {revision}），先用 get_site 重讀再提。");
        }
    }

    private static ActionStep UpdateCard(SiteChange change, SiteTarget target)
    {
        var parts = new List<string>();
        if (change.Name is { } name && name != target.Name)
        {
            parts.Add($"名稱改成「{name}」");
        }

        if (change.Url is { } url)
        {
            parts.Add(url.Length == 0 ? "清掉主要網址" : $"主要網址改成 {url}");
        }

        var onlyDescription = change.Description is not null && parts.Count == 0;
        var after = change.Description is { } text ? (text.Length == 0 ? "（清掉說明）" : text) : null;
        var previous = change.Description is not null ? target.Detail?.Description : null;
        return Step(
            onlyDescription ? "改網站說明" : "修改網站",
            target.Display,
            previous,
            after,
            parts.Count == 0 ? null : string.Join("；", parts) + "。",
            LinkOrNull(target));
    }

    private async Task<PlannedSiteChange?> ArchiveAsync(SiteChange change, int index, CancellationToken cancellationToken)
    {
        if (await TargetAsync(change, index, cancellationToken) is not { } target)
        {
            return null;
        }

        var archive = change.Action == SiteActions.Archive;
        if (IsArchived(target) == archive)
        {
            Issue(index, target.Number is null ? "siteRef" : "site", $"{target.Display}{(archive ? "已經封存了" : "沒有封存")}，這一步不會有任何改變。");
            return null;
        }

        _archived[target.Key] = archive;
        var resolved = change with { SiteRefName = ReferenceName(target) };
        return Planned(
            resolved,
            Step(archive ? "封存網站" : "取消封存網站", target.Display, note: archive ? "封存的網站只能看、取消連結與取消封存。" : null, link: LinkOrNull(target)));
    }
}
