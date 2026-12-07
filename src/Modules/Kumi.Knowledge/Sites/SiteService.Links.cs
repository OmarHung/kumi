using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Knowledge.Common;
using Kumi.Knowledge.Persistence;
using Kumi.Work;

namespace Kumi.Knowledge.Sites;

internal sealed partial class SiteService
{
    /// <summary>連結的對象：專案或項目，都用工作引擎的編號。</summary>
    private enum LinkKind
    {
        Project,
        Item,
    }

    public Task<Result<SiteDetail>> LinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken) =>
        ChangeLinkAsync(actor, number, LinkKind.Project, link: true, ct => AuthorizeProjectAsync(actor, projectKey, ct), cancellationToken);

    public Task<Result<SiteDetail>> UnlinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken) =>
        ChangeLinkAsync(actor, number, LinkKind.Project, link: false, ct => AuthorizeProjectAsync(actor, projectKey, ct), cancellationToken);

    public Task<Result<SiteDetail>> LinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken) =>
        ChangeLinkAsync(actor, number, LinkKind.Item, link: true, ct => AuthorizeItemAsync(actor, itemKey, ct), cancellationToken);

    public Task<Result<SiteDetail>> UnlinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken) =>
        ChangeLinkAsync(actor, number, LinkKind.Item, link: false, ct => AuthorizeItemAsync(actor, itemKey, ct), cancellationToken);

    public async Task<Result<IReadOnlyList<SiteSummary>>> ListForProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        var project = await work.FindVisibleProjectAsync(actor, projectKey, cancellationToken);
        if (project is null)
        {
            return new Failure(FailureKind.NotFound, WorkErrorCodes.ProjectNotFound, "找不到這個專案。");
        }

        return await SitesOfAsync(actor, db => db.SiteProjects.Where(l => l.ProjectId == project.ProjectId).Select(l => l.SiteId), cancellationToken);
    }

    public async Task<Result<IReadOnlyList<SiteSummary>>> ListForItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        var item = await work.ResolveItemAsync(actor, itemKey, cancellationToken);
        if (item.Failure is { } failure)
        {
            return failure;
        }

        var itemId = item.Value.ItemId;
        return await SitesOfAsync(actor, db => db.SiteItems.Where(l => l.ItemId == itemId).Select(l => l.SiteId), cancellationToken);
    }

    /// <summary>連到某個專案或項目的網站（含封存的，依名稱）。訪客與不在組織的人是空的清單。</summary>
    private async Task<Result<IReadOnlyList<SiteSummary>>> SitesOfAsync(
        Actor actor, Func<KnowledgeDbContext, IQueryable<Guid>> siteIdsOf, CancellationToken cancellationToken)
    {
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return new List<SiteSummary>();
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var siteIds = siteIdsOf(db);
        var rows = await db.Sites.AsNoTracking()
            .Where(s => s.OrganizationId == actor.OrganizationId && siteIds.Contains(s.Id))
            .OrderBy(s => EF.Functions.Collate(s.Name.ToLower(), "C"))
            .ThenBy(s => s.Number)
            .ToListAsync(cancellationToken);
        return rows.Select(ToSummary).ToList();
    }

    /// <summary>
    /// 連結與取消連結共用的流程。先看網站在不在，再問工作引擎有沒有權限，最後才看封存與上限：
    /// 沒有權限的人不該靠「已封存」「達上限」探到什麼。連結是網站自己的資料，不寫工作引擎的事件。
    /// </summary>
    private async Task<Result<SiteDetail>> ChangeLinkAsync(
        Actor actor, long number, LinkKind kind, bool link, Func<CancellationToken, Task<Result<Guid>>> authorize, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await KnowledgeLocks.SitesAsync(db, actor.OrganizationId, cancellationToken);
        var site = await FindAsync(db, actor.OrganizationId, number, cancellationToken);
        if (site is null)
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        var target = await authorize(cancellationToken);
        if (target.Failure is { } denied)
        {
            return denied;
        }

        var failure = link
            ? await InsertLinkAsync(db, actor, site, kind, target.Value, clock.GetUtcNow(), cancellationToken)
            : await DeleteLinkAsync(db, site, kind, target.Value, cancellationToken);
        if (failure is not null)
        {
            return failure;
        }

        await transaction.CommitAsync(cancellationToken);
        return await DetailAsync(db, actor, site, cancellationToken);
    }

    /// <summary>專案要看得到（不然 422）、呼叫者有 project.manage（封存的專案也有）。</summary>
    private async Task<Result<Guid>> AuthorizeProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken)
    {
        var project = await work.FindVisibleProjectAsync(actor, projectKey, cancellationToken);
        if (project is null)
        {
            return KnowledgeFailures.Invalid(KnowledgeErrorCodes.ProjectNotFound, "projectKey", "找不到這個專案。");
        }

        return project.Permissions.Contains(WorkPermissions.ProjectManage)
            ? project.ProjectId
            : KnowledgeFailures.Forbidden("要有這個專案的管理權限，才能連結或取消連結網站。");
    }

    /// <summary>項目要看得到、沒刪除（不然 422）、呼叫者在項目的專案有 item.update（專案封存時沒有）。</summary>
    private async Task<Result<Guid>> AuthorizeItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken)
    {
        var item = await work.ResolveItemAsync(actor, itemKey, cancellationToken);
        if (item.Failure is not null)
        {
            return KnowledgeFailures.Invalid(KnowledgeErrorCodes.SiteItemNotFound, "itemKey", "找不到這個項目。");
        }

        var projects = await work.FindVisibleProjectsAsync(actor, [item.Value.ProjectId], cancellationToken);
        return projects.TryGetValue(item.Value.ProjectId, out var project) && !project.IsArchived && project.Permissions.Contains(WorkPermissions.ItemUpdate)
            ? item.Value.ItemId
            : KnowledgeFailures.Forbidden("要能修改這個項目（專案沒有封存），才能連結或取消連結網站。");
    }

    private static async Task<Failure?> InsertLinkAsync(
        KnowledgeDbContext db, Actor actor, SiteRow site, LinkKind kind, Guid targetId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (site.ArchivedAt is not null)
        {
            return KnowledgeFailures.SiteArchived(site.Name);
        }

        if (await LinkExistsAsync(db, site.Id, kind, targetId, cancellationToken))
        {
            return null;
        }

        if (await CountLinksAsync(db, site.OrganizationId, site.Id, kind, targetId, cancellationToken) is { } reached)
        {
            return reached;
        }

        if (kind == LinkKind.Project)
        {
            db.SiteProjects.Add(new SiteProjectRow { SiteId = site.Id, ProjectId = targetId, OrganizationId = site.OrganizationId, LinkedAt = now, LinkedBy = actor.PersonId });
        }
        else
        {
            db.SiteItems.Add(new SiteItemRow { SiteId = site.Id, ItemId = targetId, OrganizationId = site.OrganizationId, LinkedAt = now, LinkedBy = actor.PersonId });
        }

        await db.SaveChangesAsync(cancellationToken);
        return null;
    }

    private static async Task<Failure?> DeleteLinkAsync(
        KnowledgeDbContext db, SiteRow site, LinkKind kind, Guid targetId, CancellationToken cancellationToken)
    {
        if (kind == LinkKind.Project)
        {
            await db.SiteProjects.Where(l => l.SiteId == site.Id && l.ProjectId == targetId).ExecuteDeleteAsync(cancellationToken);
        }
        else
        {
            await db.SiteItems.Where(l => l.SiteId == site.Id && l.ItemId == targetId).ExecuteDeleteAsync(cancellationToken);
        }

        return null;
    }

    private static Task<bool> LinkExistsAsync(KnowledgeDbContext db, Guid siteId, LinkKind kind, Guid targetId, CancellationToken cancellationToken) =>
        kind == LinkKind.Project
            ? db.SiteProjects.AnyAsync(l => l.SiteId == siteId && l.ProjectId == targetId, cancellationToken)
            : db.SiteItems.AnyAsync(l => l.SiteId == siteId && l.ItemId == targetId, cancellationToken);

    /// <summary>兩個方向的上限：這個網站已經連了多少、這個專案或項目已經連了多少網站。到了上限回失敗，沒到是 null。</summary>
    private static async Task<Failure?> CountLinksAsync(
        KnowledgeDbContext db, Guid organizationId, Guid siteId, LinkKind kind, Guid targetId, CancellationToken cancellationToken)
    {
        var (onSite, siteMax, onTarget, targetMax, noun) = kind == LinkKind.Project
            ? (await db.SiteProjects.CountAsync(l => l.OrganizationId == organizationId && l.SiteId == siteId, cancellationToken), SiteRules.MaxProjectsPerSite,
                await db.SiteProjects.CountAsync(l => l.OrganizationId == organizationId && l.ProjectId == targetId, cancellationToken), SiteRules.MaxSitesPerProject, "專案")
            : (await db.SiteItems.CountAsync(l => l.OrganizationId == organizationId && l.SiteId == siteId, cancellationToken), SiteRules.MaxItemsPerSite,
                await db.SiteItems.CountAsync(l => l.OrganizationId == organizationId && l.ItemId == targetId, cancellationToken), SiteRules.MaxSitesPerItem, "項目");
        if (onSite >= siteMax)
        {
            return KnowledgeFailures.Conflict(KnowledgeErrorCodes.SiteLinkLimitReached, $"一個網站最多連 {siteMax} 個{noun}。");
        }

        return onTarget >= targetMax
            ? KnowledgeFailures.Conflict(KnowledgeErrorCodes.SiteLinkLimitReached, $"一個{noun}最多連 {targetMax} 個網站。")
            : null;
    }
}
