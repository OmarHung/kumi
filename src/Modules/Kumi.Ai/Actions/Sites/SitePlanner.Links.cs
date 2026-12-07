using Kumi.Work;

namespace Kumi.Ai.Actions.Sites;

internal sealed partial class SitePlanner
{
    private async Task<PlannedSiteChange?> LinkProjectAsync(SiteChange change, int index, CancellationToken cancellationToken)
    {
        if (await TargetAsync(change, index, cancellationToken) is not { } target)
        {
            return null;
        }

        var link = change.Action == SiteActions.LinkProject;
        var project = await lookup.ProjectAsync(change.ProjectKey!, cancellationToken);
        if (project is null)
        {
            Issue(index, "projectKey", $"找不到專案「{change.ProjectKey}」：它不存在，或你看不到。");
            return null;
        }

        if (!project.Permissions.Contains(WorkPermissions.ProjectManage))
        {
            Forbid(index, "projectKey", $"你在專案 {project.Key} 沒有管理專案的權限，不能連結或取消連結網站。請找有權限的人，不要叫使用者自己手動做。");
            return null;
        }

        var linkKey = $"{target.Key}|p|{project.Key.ToUpperInvariant()}";
        var current = _links.TryGetValue(linkKey, out var known)
            ? known
            : target.Detail?.Projects.Any(p => string.Equals(p.Key, project.Key, StringComparison.OrdinalIgnoreCase)) ?? false;
        if (!CheckLinkState(target, index, "projectKey", link, current, $"專案 {project.Key}"))
        {
            return null;
        }

        _links[linkKey] = link;
        return Planned(
            change with { ProjectKey = project.Key, SiteRefName = ReferenceName(target) },
            Step(link ? "連結專案" : "取消連結專案", $"專案 {project.Key} {(link ? "→" : "×")} {target.Display}", link: LinkOrNull(target)));
    }

    private async Task<PlannedSiteChange?> LinkItemAsync(SiteChange change, int index, CancellationToken cancellationToken)
    {
        if (await TargetAsync(change, index, cancellationToken) is not { } target)
        {
            return null;
        }

        var link = change.Action == SiteActions.LinkItem;
        var item = await lookup.ItemAsync(change.ItemKey!, cancellationToken);
        if (item is null)
        {
            Issue(index, "itemKey", $"找不到項目「{change.ItemKey}」：它不存在、已經刪除，或你看不到。");
            return null;
        }

        if (item.Project is not { } project || project.IsArchived || !project.Permissions.Contains(WorkPermissions.ItemUpdate))
        {
            Forbid(index, "itemKey", $"你不能修改項目 {item.Item.ItemKey}（要在它的專案有修改項目的權限，而且專案沒有封存），不能連結或取消連結網站。請找有權限的人，不要叫使用者自己手動做。");
            return null;
        }

        var linkKey = $"{target.Key}|i|{item.Item.ItemKey.ToUpperInvariant()}";
        var current = _links.TryGetValue(linkKey, out var known)
            ? known
            : target.Number is { } number && (await lookup.SitesOfItemAsync(item.Item.ItemKey, cancellationToken)).Contains(number);
        if (!CheckLinkState(target, index, "itemKey", link, current, $"項目 {item.Item.ItemKey}"))
        {
            return null;
        }

        _links[linkKey] = link;
        return Planned(
            change with { ItemKey = item.Item.ItemKey, SiteRefName = ReferenceName(target) },
            Step(link ? "連結項目" : "取消連結項目", $"項目 {item.Item.ItemKey}「{item.Item.Title}」{(link ? "→" : "×")} {target.Display}", link: LinkOrNull(target)));
    }

    /// <summary>連結只能連在沒封存的網站上；已經連著的再連、本來就沒連的取消連結都是空的一步，不讓它出現在卡片上。</summary>
    private bool CheckLinkState(SiteTarget target, int index, string field, bool link, bool currentlyLinked, string what)
    {
        if (link && !RequireActive(target, index, "連結"))
        {
            return false;
        }

        if (link == currentlyLinked)
        {
            Issue(index, field, link ? $"{what}已經連在{target.Display}了。" : $"{what}本來就沒有連在{target.Display}。");
            return false;
        }

        return true;
    }
}
