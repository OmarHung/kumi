using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Knowledge.Common;
using Kumi.Work;

namespace Kumi.Knowledge.Sites;

/// <summary>項目清單依網站篩選與「網站」欄（internal/HANDOFF-sites-2.md）。</summary>
internal sealed partial class SiteService
{
    public async Task<Result<IReadOnlyList<Guid>>> LinkedItemIdsAsync(Actor actor, long number, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var site = await FindAsync(db, actor.OrganizationId, number, cancellationToken);
        if (site is null)
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        // 看不看得到項目交給工作引擎的清單（ItemScope）；這裡連已刪除的也回，和那邊取交集就不會漏。
        return await db.SiteItems.AsNoTracking()
            .Where(l => l.OrganizationId == actor.OrganizationId && l.SiteId == site.Id)
            .Select(l => l.ItemId)
            .ToListAsync(cancellationToken);
    }

    public async Task<Result<IReadOnlyList<ItemSites>>> ListForProjectItemsAsync(
        Actor actor, string projectKey, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        var project = await work.FindVisibleProjectAsync(actor, projectKey, cancellationToken);
        if (project is null)
        {
            return new Failure(FailureKind.NotFound, WorkErrorCodes.ProjectNotFound, "找不到這個專案。");
        }

        if (!await CanUseAsync(actor, cancellationToken))
        {
            return new List<ItemSites>();
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        // 連結表沒有專案欄（項目搬專案時不必同步），所以先取組織全部的連結，再讓工作引擎過濾成這個專案看得到的項目。
        var links = await db.SiteItems.AsNoTracking()
            .Where(l => l.OrganizationId == actor.OrganizationId)
            .Select(l => new { l.SiteId, l.ItemId })
            .ToListAsync(cancellationToken);
        if (links.Count == 0)
        {
            return new List<ItemSites>();
        }

        var visible = await work.FindVisibleItemsAsync(actor, [.. links.Select(l => l.ItemId).Distinct()], cancellationToken);
        var inProject = visible.Values.Where(i => i.ProjectId == project.ProjectId).ToDictionary(i => i.ItemId);
        if (inProject.Count == 0)
        {
            return new List<ItemSites>();
        }

        var siteIds = links.Where(l => inProject.ContainsKey(l.ItemId)).Select(l => l.SiteId).Distinct().ToArray();
        var sites = await db.Sites.AsNoTracking()
            .Where(s => s.OrganizationId == actor.OrganizationId && siteIds.Contains(s.Id))
            .ToListAsync(cancellationToken);
        var ordered = sites
            .OrderBy(s => s.Name.ToLowerInvariant(), StringComparer.Ordinal)
            .ThenBy(s => s.Number)
            .ToDictionary(s => s.Id, ToSummary);

        return links
            .Where(l => inProject.ContainsKey(l.ItemId) && ordered.ContainsKey(l.SiteId))
            .GroupBy(l => l.ItemId)
            .Select(g => new ItemSites(
                inProject[g.Key].ItemKey,
                [.. g.Select(l => ordered[l.SiteId]).OrderBy(s => s.Name.ToLowerInvariant(), StringComparer.Ordinal).ThenBy(s => s.Number)]))
            .OrderBy(i => NumberOf(i.ItemKey))
            .ToList();
    }
}
