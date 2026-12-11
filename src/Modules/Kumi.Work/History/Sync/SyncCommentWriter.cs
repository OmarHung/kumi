using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Work.Access;
using Kumi.Work.Activities;
using Kumi.Work.Events;
using Kumi.Work.Items;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 一筆「來源上改了或刪了留言」的同步。和一般的編輯、刪除不同：不看是不是作者（匯入的留言署的是被歸屬的人，一般的路誰都不能改），
/// 時間用給的，事件標歷史（不通知）。內容的規則與版本的上限和一般的編輯是同一份（<see cref="CommentRules"/>、<see cref="CommentRevisions"/>）。
/// 項目的 updatedAt 與留言在時間軸上的位置都不動。
/// </summary>
internal sealed class SyncCommentWriter(SyncRowScope scope, Actor actor, string source, TimeProvider time)
{
    private WorkDbContext Db => scope.Db;

    public async Task<SyncOutcome<HistoryTargetRef, HistoryTargetRef>> EditAsync(int index, HistoryCommentEdit edit, CancellationToken cancellationToken)
    {
        const string collection = "edits";
        if (HistoryRules.ExternalIdProblem(edit.ExternalId) is { } idProblem)
        {
            return Fail(collection, index, "external_id", idProblem);
        }

        var found = await SyncTargets.FindCommentAsync(Db, scope.Access, actor, source, edit.ExternalId, cancellationToken);
        if (found.SkipReason is { } reason)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Skip(reason);
        }

        var (item, row) = (found.Item!, found.Comment!);
        if (row.DeletedAt is not null)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Skip(HistorySkipReasons.Deleted);
        }

        var at = HistoryRules.Normalize(edit.At);
        var body = CommentRules.Check(edit.Body);
        List<FailureDetail> problems = [];
        if (body.Failure is { } invalidBody)
        {
            problems.AddRange(invalidBody.Details.Select(d => HistoryRules.Problem(collection, index, d.Path, d.Message)));
        }

        if (HistoryRules.TimeProblem(at, time) is { } timeProblem)
        {
            problems.Add(HistoryRules.Problem(collection, index, "at", timeProblem));
        }

        if (problems.Count > 0)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Fail(problems);
        }

        var target = Target(edit.ExternalId, item, row);
        var previous = ActivityRecords.StoredComment(row);
        if (string.Equals(previous, body.Value, StringComparison.Ordinal))
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Unchanged(target);
        }

        if (await CommentRevisions.KeepAsync(Db, time, row, previous, cancellationToken) is { } tooMany)
        {
            return Fail(collection, index, "external_id", tooMany.Message, tooMany.Code);
        }

        // 來源給的時間比留言本身或上一次編輯還早時（時鐘或排序的誤差），不讓編輯時間倒退到建立之前。
        var editedAt = new[] { at, row.At, row.EditedAt ?? at }.Max();
        var content = ActivityRecords.CommentContent(body.Value);
        await Db.ItemActivities
            .Where(a => a.OrganizationId == row.OrganizationId && a.Id == row.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(a => a.Content, content).SetProperty(a => a.EditedAt, (DateTimeOffset?)editedAt), cancellationToken);

        // 提及是空的：歷史不通知，也不讓編輯補發提及。事件的人是留言的作者（內容是他寫的，作者不變）。
        var author = actor with { PersonId = row.ActorId };
        Db.Events.Add(ItemEvents.CommentEdited(author, scope.Access, item, at, body.Value, [], row.Id, history: true));
        await scope.SaveAndCommitAsync(cancellationToken);
        return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Applied(target);
    }

    public async Task<SyncOutcome<HistoryTargetRef, HistoryTargetRef>> DeleteAsync(int index, HistoryDeletion deletion, CancellationToken cancellationToken)
    {
        const string collection = "deletions";
        if (HistoryRules.ExternalIdProblem(deletion.ExternalId) is { } idProblem)
        {
            return Fail(collection, index, "external_id", idProblem);
        }

        var found = await SyncTargets.FindCommentAsync(Db, scope.Access, actor, source, deletion.ExternalId, cancellationToken);
        if (found.SkipReason is { } reason)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Skip(reason);
        }

        var (item, row) = (found.Item!, found.Comment!);
        var target = Target(deletion.ExternalId, item, row);
        if (row.DeletedAt is not null)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Unchanged(target);
        }

        var at = HistoryRules.Normalize(deletion.At);
        var problems = await SyncSignature.ProblemsAsync(
            Db, scope.Access, collection, index, deletion.DeletedBy, "deleted_by", "刪除的人", at, time, cancellationToken);
        if (problems.Count > 0)
        {
            return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Fail(problems);
        }

        await Db.ItemActivities
            .Where(a => a.OrganizationId == row.OrganizationId && a.Id == row.Id)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(a => a.DeletedAt, (DateTimeOffset?)at).SetProperty(a => a.DeletedBy, (Guid?)deletion.DeletedBy),
                cancellationToken);
        var deleter = actor with { PersonId = deletion.DeletedBy };
        Db.Events.Add(ItemEvents.CommentDeleted(deleter, scope.Access, item, at, row.Id, history: true));
        await scope.SaveAndCommitAsync(cancellationToken);
        return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Applied(target);
    }

    private HistoryTargetRef Target(string externalId, ItemEntity item, ItemActivityEntity row) =>
        new(externalId, ItemKeys.Format(scope.Access.Project.Key, item.Number), row.Id);

    private static SyncOutcome<HistoryTargetRef, HistoryTargetRef> Fail(
        string collection, int index, string field, string message, string? code = null)
    {
        var problem = HistoryRules.Problem(collection, index, field, message);
        return SyncOutcome<HistoryTargetRef, HistoryTargetRef>.Fail([code is null ? problem : problem with { Code = code }]);
    }
}
