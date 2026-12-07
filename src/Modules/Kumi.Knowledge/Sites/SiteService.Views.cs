using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Knowledge.Persistence;
using Kumi.Work;

namespace Kumi.Knowledge.Sites;

internal sealed partial class SiteService
{
    private static SiteSummary ToSummary(SiteRow row) =>
        new(row.Id, row.Number, row.Name, row.Url, row.ArchivedAt, row.CreatedAt, row.CreatedBy, row.UpdatedAt, row.UpdatedBy);

    /// <summary>清單的幾列，連同各自連結的專案（只列呼叫者看得到的）。工作引擎只問一次。</summary>
    private async Task<IReadOnlyList<SiteListEntry>> EntriesAsync(
        KnowledgeDbContext db, Actor actor, IReadOnlyList<SiteRow> rows, string? search, CancellationToken cancellationToken)
    {
        if (rows.Count == 0)
        {
            return [];
        }

        var siteIds = rows.Select(r => r.Id).ToArray();
        var links = await db.SiteProjects.AsNoTracking()
            .Where(l => l.OrganizationId == actor.OrganizationId && siteIds.Contains(l.SiteId))
            .Select(l => new { l.SiteId, l.ProjectId })
            .ToListAsync(cancellationToken);
        var visible = await VisibleProjectsAsync(actor, [.. links.Select(l => l.ProjectId).Distinct()], cancellationToken);
        return
        [
            .. rows.Select(row => new SiteListEntry(
                ToSummary(row),
                [
                    .. links.Where(l => l.SiteId == row.Id && visible.ContainsKey(l.ProjectId))
                        .Select(l => visible[l.ProjectId])
                        .OrderBy(p => p.Key, StringComparer.OrdinalIgnoreCase)
                        .Select(p => new SiteProjectRef(p.Key, p.Name, p.IsArchived)),
                ])
            {
                Snippet = SnippetOf(row, search),
            }),
        ];
    }

    /// <summary>名稱與網址都沒比對到、只有說明比對到時才帶摘錄（和專案搜尋同一份規則）：其他情況看名稱或網址就知道為什麼出現。</summary>
    private static string? SnippetOf(SiteRow row, string? search)
    {
        if (search is null
            || row.Name.Contains(search, StringComparison.OrdinalIgnoreCase)
            || row.Url?.Contains(search, StringComparison.OrdinalIgnoreCase) == true)
        {
            return null;
        }

        return TextSnippet.From(row.Description, search);
    }

    /// <summary>一個網站的全部：專案與項目只列呼叫者看得到的，項目照 ItemScope、已刪除的不列。</summary>
    private async Task<SiteDetail> DetailAsync(KnowledgeDbContext db, Actor actor, SiteRow row, CancellationToken cancellationToken)
    {
        var projectIds = await db.SiteProjects.AsNoTracking()
            .Where(l => l.OrganizationId == actor.OrganizationId && l.SiteId == row.Id)
            .Select(l => l.ProjectId)
            .ToListAsync(cancellationToken);
        var visibleProjects = await VisibleProjectsAsync(actor, projectIds, cancellationToken);
        var projects = visibleProjects.Values
            .OrderBy(p => p.Key, StringComparer.OrdinalIgnoreCase)
            .Select(p => new SiteProjectLink(p.Key, p.Name, p.IsArchived, p.Permissions.Contains(WorkPermissions.ProjectManage)))
            .ToList();

        var (items, itemCount) = await ItemLinksAsync(db, actor, row.Id, cancellationToken);
        return new SiteDetail(
            ToSummary(row),
            row.Description,
            row.DescriptionRevision,
            row.DescriptionUpdatedAt,
            row.DescriptionUpdatedBy,
            projects,
            items,
            itemCount);
    }

    /// <summary>最近更新的 <see cref="SiteRules.ItemsShown"/> 個連結項目，以及看得到的總數。</summary>
    private async Task<(IReadOnlyList<SiteItemLink> Items, int Count)> ItemLinksAsync(
        KnowledgeDbContext db, Actor actor, Guid siteId, CancellationToken cancellationToken)
    {
        var itemIds = await db.SiteItems.AsNoTracking()
            .Where(l => l.OrganizationId == actor.OrganizationId && l.SiteId == siteId)
            .Select(l => l.ItemId)
            .ToListAsync(cancellationToken);
        if (itemIds.Count == 0)
        {
            return ([], 0);
        }

        var visible = await work.FindVisibleItemsAsync(actor, itemIds, cancellationToken);
        var shown = visible.Values
            .OrderByDescending(i => i.UpdatedAt)
            .ThenBy(i => i.ProjectKey, StringComparer.Ordinal)
            .ThenBy(i => NumberOf(i.ItemKey))
            .Take(SiteRules.ItemsShown)
            .ToList();
        var projects = await VisibleProjectsAsync(actor, [.. shown.Select(i => i.ProjectId).Distinct()], cancellationToken);
        return (
            [.. shown.Select(item => ToItemLink(item, projects.GetValueOrDefault(item.ProjectId)))],
            visible.Count);
    }

    /// <summary>取消連結要在項目的專案有 item.update，專案封存時沒有。</summary>
    private static SiteItemLink ToItemLink(VisibleItem item, ProjectAccessSummary? project) =>
        new(
            item.ItemKey,
            item.ProjectKey,
            item.Title,
            item.State,
            item.StateName,
            StateCategoryText.Of(item.StateCategory),
            item.AssigneeId,
            item.UpdatedAt,
            project is { IsArchived: false } && project.Permissions.Contains(WorkPermissions.ItemUpdate));

    private async Task<IReadOnlyDictionary<Guid, ProjectAccessSummary>> VisibleProjectsAsync(
        Actor actor, IReadOnlyCollection<Guid> projectIds, CancellationToken cancellationToken) =>
        projectIds.Count == 0
            ? new Dictionary<Guid, ProjectAccessSummary>()
            : await work.FindVisibleProjectsAsync(actor, projectIds, cancellationToken);

    /// <summary>項目編號「代號-流水號」的流水號，同一個更新時刻時用它排，PRJ-2 排在 PRJ-10 前面。</summary>
    private static long NumberOf(string itemKey) =>
        long.TryParse(itemKey[(itemKey.LastIndexOf('-') + 1)..], out var number) ? number : 0;
}
