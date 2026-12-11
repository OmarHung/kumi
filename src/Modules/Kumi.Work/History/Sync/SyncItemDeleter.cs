using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Work.Access;
using Kumi.Work.Activities;
using Kumi.Work.Events;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 一筆「來源上刪了項目」的同步：連同還沒刪除的下層一起刪（來源上下層會跟著上層消失），每個刪掉的項目各留一筆活動與事件，
/// 刪除的人與時間都是給的。和一般的刪除不同：一般的有下層就擋下，這裡的下層是來源上已經不在的東西，留著只會變成孤兒。
/// </summary>
internal sealed class SyncItemDeleter(SyncRowScope scope, Actor actor, string source, TimeProvider time, HistoryActivityIds ids)
{
    private const string Collection = "deletions";

    // 和上層關係的深度上限（ParentRules）一致：正常的資料不會超過，超過表示資料壞了，不再往下找。
    private const int MaxDepth = 100;

    private WorkDbContext Db => scope.Db;

    public async Task<SyncOutcome<HistoryTargetRef, HistoryTargetRef>> RunAsync(
        int index, HistoryDeletion deletion, CancellationToken cancellationToken)
    {
        if (HistoryRules.ExternalIdProblem(deletion.ExternalId) is { } idProblem)
        {
            return Fail(index, "external_id", idProblem);
        }

        var found = await SyncTargets.FindItemAsync(Db, scope.Access, actor, source, deletion.ExternalId, cancellationToken);
        var key = found.Item is null ? string.Empty : ItemKeys.Format(scope.Access.Project.Key, found.Item.Number);
        if (found.SkipReason == HistorySkipReasons.Deleted)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Unchanged(new HistoryTargetRef(deletion.ExternalId, key, found.Item!.Id));
        }

        if (found.SkipReason is { } reason)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Skip(reason);
        }

        var at = HistoryRules.Normalize(deletion.At);
        if (await SyncSignature.ProblemsAsync(Db, scope.Access, Collection, index, deletion.DeletedBy, "deleted_by", "刪除的人", at, time, cancellationToken) is { Count: > 0 } problems)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Fail(problems);
        }

        var root = await SyncTargets.LockItemAsync(Db, actor.OrganizationId, found.Item!.Id, cancellationToken);
        if (root is null)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Unchanged(new HistoryTargetRef(deletion.ExternalId, key, found.Item.Id));
        }

        var subtree = await LockSubtreeAsync(root, cancellationToken);
        if (subtree.Any(item => !scope.Access.Items.Contains(item)))
        {
            return Fail(index, "external_id", "底下有你看不到的項目，不能一起刪除。請讓看得到全部項目的人來同步。");
        }

        await DeleteAllAsync(subtree, deletion.DeletedBy, at, cancellationToken);
        await scope.SaveAndCommitAsync(cancellationToken);
        return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Applied(new HistoryTargetRef(deletion.ExternalId, key, root.Id));
    }

    /// <summary>
    /// 項目與它所有沒刪除的下層，一層一層往下找、一層一層鎖住（上層先）：等到鎖的時候，同時要掛到某個下層底下的新增或修改已經提交，
    /// 往下一層找時看得到它，不會留下一個沒被刪的孤兒。
    /// </summary>
    private async Task<List<ItemEntity>> LockSubtreeAsync(ItemEntity root, CancellationToken cancellationToken)
    {
        List<ItemEntity> all = [root];
        HashSet<Guid> seen = [root.Id];
        Guid[] frontier = [root.Id];
        for (var depth = 0; depth < MaxDepth && frontier.Length > 0; depth++)
        {
            var parents = frontier;
            var organizationId = actor.OrganizationId;
            var children = await Db.Items
                .FromSql($"""
                    SELECT * FROM work.items
                    WHERE organization_id = {organizationId} AND parent_id = ANY({parents}) AND deleted_at IS NULL
                    FOR NO KEY UPDATE
                    """)
                .AsNoTracking()
                .ToListAsync(cancellationToken);
            var fresh = children.Where(child => seen.Add(child.Id)).OrderBy(child => child.Number).ToList();
            all.AddRange(fresh);
            frontier = [.. fresh.Select(child => child.Id)];
        }

        return all;
    }

    private async Task DeleteAllAsync(IReadOnlyList<ItemEntity> items, Guid deletedBy, DateTimeOffset at, CancellationToken cancellationToken)
    {
        var author = actor with { PersonId = deletedBy };
        foreach (var item in items)
        {
            await ItemStore.WriteDeletedAsync(Db, item, deletedBy, at, cancellationToken);
            var activity = ids.Assign(ActivityRecords.Deleted(author, item, at) with { ImportedFrom = source });
            Db.ItemActivities.Add(activity);
            Db.Events.Add(ItemEvents.Deleted(author, scope.Access, item, at, activity.Id, history: true));
        }
    }

    private static SyncOutcome<HistoryTargetRef, HistoryTargetRef> Fail(int index, string field, string message) =>
        SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Fail([HistoryRules.Problem(Collection, index, field, message)]);
}
