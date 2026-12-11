using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Blueprint.Model;
using Kumi.Work.Access;
using Kumi.Work.Activities;
using Kumi.Work.Common;
using Kumi.Work.Events;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 一筆「來源上改了項目」的同步。欄位的檢查就是一般修改的（<see cref="ItemRules"/>），這裡另外處理外部編號、署名與時間、
/// 狀態（直接設定，不走轉換）、上層（外部編號換成項目編號）。呼叫端已經開好交易並鎖住專案。
/// </summary>
internal sealed class SyncItemUpdater(SyncRowScope scope, Actor actor, string source, TimeProvider time, HistoryActivityIds ids)
{
    private const string Collection = "updates";

    private WorkDbContext Db => scope.Db;

    private ProjectAccess Access => scope.Access;

    public async Task<SyncOutcome<HistoryItemChange, HistoryItemRef>> RunAsync(
        int index, HistoryItemUpdate update, CancellationToken cancellationToken)
    {
        if (HistoryRules.ExternalIdProblem(update.ExternalId) is { } idProblem)
        {
            return Fail(index, "external_id", idProblem);
        }

        var found = await SyncTargets.FindItemAsync(Db, Access, actor, source, update.ExternalId, cancellationToken);
        if (found.SkipReason is { } reason)
        {
            return SyncOutcome<HistoryItemChange, HistoryItemRef>.Skip(reason);
        }

        var item = await SyncTargets.LockItemAsync(Db, actor.OrganizationId, found.Item!.Id, cancellationToken);
        if (item is null)
        {
            return SyncOutcome<HistoryItemChange, HistoryItemRef>.Skip(HistorySkipReasons.Deleted);
        }

        if (!Access.Schema.ItemTypes.TryGetValue(item.Type, out var itemType))
        {
            return Fail(index, "type", "這個項目的類型已經不在專案的藍圖裡。");
        }

        var at = HistoryRules.Normalize(update.At);
        var problems = new List<FailureDetail>();
        var patch = await BuildPatchAsync(index, update, problems, cancellationToken);
        var state = StateOf(index, update, itemType, problems);
        problems.AddRange(await SyncSignature.ProblemsAsync(
            Db, Access, Collection, index, update.ChangedBy, "changed_by", "修改的人", at, time, cancellationToken));
        var checkedChanges = await ItemRules.CheckAsync(Db, Access, itemType, item, patch, cancellationToken);
        problems.AddRange(RowProblems(index, checkedChanges.Failure, patch));
        if (problems.Count > 0)
        {
            return SyncOutcome<HistoryItemChange, HistoryItemRef>.Fail(problems);
        }

        var changes = checkedChanges.Value.WithoutUnchanged(item, Access.Schema);
        var newState = state is not null && state.Key != item.State ? state : null;
        var key = ItemKeys.Format(Access.Project.Key, item.Number);
        if (changes.IsEmpty && newState is null)
        {
            return SyncOutcome<HistoryItemChange, HistoryItemRef>.Unchanged(new HistoryItemRef(update.ExternalId, key));
        }

        var applied = await ApplyAsync(update, item, itemType, changes, newState, at, cancellationToken);
        await scope.SaveAndCommitAsync(cancellationToken);
        return SyncOutcome<HistoryItemChange, HistoryItemRef>.Applied(new HistoryItemChange(update.ExternalId, key, applied));
    }

    /// <summary>項目的 updatedAt 變成 max(現在的, At)：舊的同步補進來的修改不會讓項目看起來比較久沒動。</summary>
    private async Task<IReadOnlyList<HistoryFieldChange>> ApplyAsync(
        HistoryItemUpdate update, ItemEntity item, ItemType itemType, ItemChanges changes, WorkflowState? newState, DateTimeOffset at,
        CancellationToken cancellationToken)
    {
        var author = actor with { PersonId = update.ChangedBy };
        var updatedAt = at > item.UpdatedAt ? at : item.UpdatedAt;
        var current = item;
        IReadOnlyList<FieldChange> described = [];
        if (!changes.IsEmpty)
        {
            current = changes.ApplyTo(item, updatedAt);
            await ItemStore.WriteAsync(Db, current, changes, cancellationToken);
            described = await ActivityChanges.DescribeAsync(Db, Access, itemType, item, changes, cancellationToken);
            var activity = ids.Assign(ActivityRecords.Updated(author, item, at, described) with { ImportedFrom = source });
            Db.ItemActivities.Add(activity);
            Db.Events.Add(ItemEvents.Updated(author, Access, item, current, described, [], activity.Id, history: true, at: at));
        }

        if (newState is not null)
        {
            var moved = current with { State = newState.Key, StateCategory = StateCategoryText.ToText(newState.Category), UpdatedAt = updatedAt };
            await ItemStore.WriteStateAsync(Db, moved, cancellationToken);
            var activity = ids.Assign(ActivityRecords.Transitioned(author, current, at, current.State, moved.State) with { ImportedFrom = source });
            Db.ItemActivities.Add(activity);
            Db.Events.Add(ItemEvents.Transitioned(author, Access, itemType, current, moved, activity.Id, history: true, at: at));
        }

        var reported = SyncFieldChanges.Of(item, changes, itemType, described, newState?.Key);
        return await SyncParentVisibility.HideUnseenAsync(Db, Access, actor.OrganizationId, reported, cancellationToken);
    }

    /// <summary>沒給的欄位不動。上層用外部編號：換成同一個專案裡的項目編號，null 是移到最上層。</summary>
    private async Task<WorkItemPatch> BuildPatchAsync(
        int index, HistoryItemUpdate update, List<FailureDetail> problems, CancellationToken cancellationToken)
    {
        var parent = default(Optional<string?>);
        if (update.ParentExternalId.HasValue)
        {
            parent = new Optional<string?>(await ParentKeyAsync(index, update.ParentExternalId.Value, problems, cancellationToken));
        }

        return new WorkItemPatch
        {
            Title = update.Title,
            Description = update.Description,
            AssigneeId = update.AssigneeId,
            Priority = update.Priority,
            StartDate = update.StartDate,
            DueDate = update.DueDate,
            Estimate = update.Estimate,
            ParentKey = parent,
            Fields = update.Fields ?? new Dictionary<string, System.Text.Json.JsonElement>(),
        };
    }

    private async Task<string?> ParentKeyAsync(int index, string? externalId, List<FailureDetail> problems, CancellationToken cancellationToken)
    {
        if (externalId is null)
        {
            return null;
        }

        var found = await HistoryRefs.FindAsync(Db, actor.OrganizationId, source, HistoryRefKind.Item, [externalId], cancellationToken);
        var notImported = HistoryRules.Problem(Collection, index, "parent_external_id", $"找不到上層{TextRules.Quote(externalId)}：它要先匯入過。");
        if (!found.TryGetValue(externalId, out var reference))
        {
            problems.Add(notImported);
            return null;
        }

        if (reference.ProjectId != Access.Project.Id)
        {
            // 別的專案不透露它的項目編號。
            problems.Add(HistoryRules.Problem(Collection, index, "parent_external_id", $"上層{TextRules.Quote(externalId)}在別的專案，上層要在同一個專案。"));
            return null;
        }

        // 看不到的上層（只看自己項目的角色）和沒匯入過是同一個回答，不透露項目編號。
        var visible = await Access.Items.Apply(Db.Items.AsNoTracking())
            .AnyAsync(i => i.OrganizationId == actor.OrganizationId && i.Id == reference.ItemId, cancellationToken);
        if (!visible)
        {
            problems.Add(notImported);
            return null;
        }

        return reference.ItemKey;
    }

    /// <summary>狀態直接設定：不看轉換規則與角色，只確認它在這個類型的流程裡。null 是不改。</summary>
    private WorkflowState? StateOf(int index, HistoryItemUpdate update, ItemType itemType, List<FailureDetail> problems)
    {
        if (!update.State.HasValue)
        {
            return null;
        }

        var workflow = Access.Schema.WorkflowOf(itemType);
        var found = update.State.Value is { } key ? workflow.States.FirstOrDefault(s => s.Key == key) : null;
        if (found is null)
        {
            var known = string.Join("、", workflow.States.Select(s => TextRules.Quote(s.Key)));
            problems.Add(HistoryRules.Problem(
                Collection, index, "state", $"{TextRules.Quote(itemType.Name)}的流程沒有{TextRules.Quote(update.State.Value)}這個狀態。可以用的狀態：{known}。"));
        }

        return found;
    }

    /// <summary>一般修改的問題照搬，路徑加上 updates/索引/；自訂欄位的路徑是 fields.&lt;key&gt;。</summary>
    private static IEnumerable<FailureDetail> RowProblems(int index, Failure? failure, WorkItemPatch patch)
    {
        if (failure is null)
        {
            return [];
        }

        var details = failure.Details.Count > 0
            ? failure.Details
            : [new FailureDetail(WorkErrorCodes.ImportInvalid, string.Empty, failure.Message)];
        return details.Select(d => d with
        {
            Path = patch.Fields.ContainsKey(d.Path) ? $"{Collection}/{index}/fields.{d.Path}" : $"{Collection}/{index}/{d.Path}".TrimEnd('/'),
        });
    }

    private static SyncOutcome<HistoryItemChange, HistoryItemRef> Fail(int index, string field, string message) =>
        SyncOutcome<HistoryItemChange, HistoryItemRef>.Fail([HistoryRules.Problem(Collection, index, field, message)]);
}
