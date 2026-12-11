using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Work.Access;
using Kumi.Work.Activities;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>外部編號對到的、這個專案裡呼叫者看得到的項目；<see cref="SkipReason"/> 不是 null 時找不到，原因見 <see cref="HistorySkipReasons"/>。</summary>
internal sealed record SyncItemTarget(ItemEntity? Item, string? SkipReason);

/// <summary>一則匯入過的留言，連同它所在的項目（已經鎖住）。</summary>
internal sealed record SyncCommentTarget(HistoryRefRow? Reference, ItemEntity? Item, ItemActivityEntity? Comment, string? SkipReason);

/// <summary>
/// 四種同步共用的「外部編號 → 資料」。找不到、在別的專案、看不到、已經刪除都只回略過的原因，不透露別的專案有什麼：
/// 看不到的項目（只看自己項目的角色）和沒匯入過是同一個回答，別的專案不論看不看得到都是 other_project。
/// </summary>
internal static class SyncTargets
{
    public static async Task<SyncItemTarget> FindItemAsync(
        WorkDbContext db, ProjectAccess access, Actor actor, string source, string externalId, CancellationToken cancellationToken)
    {
        var found = await HistoryRefs.FindAsync(db, actor.OrganizationId, source, HistoryRefKind.Item, [externalId], cancellationToken);
        if (!found.TryGetValue(externalId, out var reference))
        {
            return new SyncItemTarget(null, HistorySkipReasons.NotImported);
        }

        if (reference.ProjectId != access.Project.Id)
        {
            return new SyncItemTarget(null, HistorySkipReasons.OtherProject);
        }

        // 範圍外的項目當作沒匯入過；刪除的也讀進來，才分得出「看得到、但已經刪除」。
        var item = await access.Items.Apply(db.Items.AsNoTracking())
            .FirstOrDefaultAsync(i => i.OrganizationId == actor.OrganizationId && i.Id == reference.ItemId, cancellationToken);
        if (item is null)
        {
            return new SyncItemTarget(null, HistorySkipReasons.NotImported);
        }

        return new SyncItemTarget(item, item.DeletedAt is null ? null : HistorySkipReasons.Deleted);
    }

    /// <summary>
    /// 鎖住項目那一列（和一般的修改、刪除、編輯留言同一種鎖，兩邊排隊）並讀回鎖住之後的樣子；鎖的時候被刪除了就是 null。
    /// </summary>
    public static async Task<ItemEntity?> LockItemAsync(WorkDbContext db, Guid organizationId, Guid itemId, CancellationToken cancellationToken)
    {
        var rows = await db.Items
            .FromSql($"""
                SELECT * FROM work.items
                WHERE organization_id = {organizationId} AND id = {itemId} AND deleted_at IS NULL
                FOR NO KEY UPDATE
                """)
            .AsNoTracking()
            .ToListAsync(cancellationToken);
        return rows.SingleOrDefault();
    }

    /// <summary>
    /// 一則匯入過的留言。項目已經刪除是 item_deleted；留言要是這個項目裡的留言活動。
    /// 項目鎖住之後才讀留言：一般的編輯、刪除也先鎖項目，兩邊讀到的留言內容是排隊後的。
    /// </summary>
    public static async Task<SyncCommentTarget> FindCommentAsync(
        WorkDbContext db, ProjectAccess access, Actor actor, string source, string externalId, CancellationToken cancellationToken)
    {
        var found = await HistoryRefs.FindAsync(db, actor.OrganizationId, source, HistoryRefKind.Comment, [externalId], cancellationToken);
        if (!found.TryGetValue(externalId, out var reference))
        {
            return Missing(HistorySkipReasons.NotImported);
        }

        if (reference.ProjectId != access.Project.Id)
        {
            return Missing(HistorySkipReasons.OtherProject);
        }

        var visible = await access.Items.Apply(db.Items.AsNoTracking())
            .FirstOrDefaultAsync(i => i.OrganizationId == actor.OrganizationId && i.Id == reference.ItemId, cancellationToken);
        if (visible is null)
        {
            return Missing(HistorySkipReasons.NotImported);
        }

        var item = visible.DeletedAt is null ? await LockItemAsync(db, actor.OrganizationId, visible.Id, cancellationToken) : null;
        if (item is null)
        {
            return Missing(HistorySkipReasons.ItemDeleted);
        }

        var commented = ActivityRecords.CommentedKind;
        var comment = await db.ItemActivities.AsNoTracking().FirstOrDefaultAsync(
            a => a.OrganizationId == actor.OrganizationId && a.Id == reference.TargetId && a.ItemId == item.Id && a.Kind == commented,
            cancellationToken);
        return comment is null ? Missing(HistorySkipReasons.NotImported) : new SyncCommentTarget(reference, item, comment, null);
    }

    private static SyncCommentTarget Missing(string reason) => new(null, null, null, reason);
}
