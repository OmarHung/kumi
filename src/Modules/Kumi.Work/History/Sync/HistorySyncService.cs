using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Work.Blueprints;
using Kumi.Work.Common;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 歷史匯入的同步（<see cref="IHistorySyncService"/>）。權限、封存的專案先在一個空的交易裡確認（整個請求直接回失敗），
/// 之後一筆一筆各自一個交易（<see cref="SyncRowScope"/>）：一筆有問題只放進 Failed，前面做完的留著。
/// 項目的修改在 <see cref="SyncItemUpdater"/>，刪除在 <see cref="SyncItemDeleter"/>，留言在 <see cref="SyncCommentWriter"/>。
/// </summary>
internal sealed class HistorySyncService(
    IDbContextFactory<WorkDbContext> contexts, BlueprintCache cache, TimeProvider time) : IHistorySyncService
{
    private const string UpdatesPath = "updates";
    private const string DeletionsPath = "deletions";
    private const string EditsPath = "edits";

    public async Task<Result<HistoryItemUpdatesResult>> UpdateItemsAsync(
        Actor actor, string projectKey, HistoryItemUpdates updates, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(updates);
        var invalid = await CheckAsync(actor, projectKey, updates.Source, UpdatesPath, updates.Updates, HistoryItemUpdates.MaxUpdates, cancellationToken);
        if (invalid is not null)
        {
            return invalid;
        }

        var batch = new SyncBatch<HistoryItemChange, HistoryItemRef>();
        var ids = new HistoryActivityIds();
        for (var index = 0; index < updates.Updates.Count; index++)
        {
            var update = updates.Updates[index];
            var row = await RunRowAsync(
                actor, projectKey, updates.Source, (scope, token) => new SyncItemUpdater(scope, actor, updates.Source, time, ids).RunAsync(index, update, token), cancellationToken);
            if (row.Failure is { } failure)
            {
                return failure;
            }

            batch.Add(update.ExternalId, row.Value);
        }

        return new HistoryItemUpdatesResult(batch.Done, batch.Same, batch.Skipped, batch.Failed);
    }

    public async Task<Result<HistoryDeletionsResult>> DeleteItemsAsync(
        Actor actor, string projectKey, HistoryDeletions deletions, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(deletions);
        var invalid = await CheckAsync(actor, projectKey, deletions.Source, DeletionsPath, deletions.Deletions, HistoryDeletions.MaxDeletions, cancellationToken);
        if (invalid is not null)
        {
            return invalid;
        }

        var ids = new HistoryActivityIds();
        return await RunDeletionsAsync(
            actor, projectKey, deletions, (scope, deletion, index, token) => new SyncItemDeleter(scope, actor, deletions.Source, time, ids).RunAsync(index, deletion, token), cancellationToken);
    }

    public async Task<Result<HistoryCommentEditsResult>> EditCommentsAsync(
        Actor actor, string projectKey, HistoryCommentEdits edits, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(edits);
        var invalid = await CheckAsync(actor, projectKey, edits.Source, EditsPath, edits.Edits, HistoryCommentEdits.MaxEdits, cancellationToken);
        if (invalid is not null)
        {
            return invalid;
        }

        var batch = new SyncBatch<HistoryTargetRef, HistoryTargetRef>();
        for (var index = 0; index < edits.Edits.Count; index++)
        {
            var edit = edits.Edits[index];
            var row = await RunRowAsync(
                actor, projectKey, edits.Source, (scope, token) => new SyncCommentWriter(scope, actor, edits.Source, time).EditAsync(index, edit, token), cancellationToken);
            if (row.Failure is { } failure)
            {
                return failure;
            }

            batch.Add(edit.ExternalId, row.Value);
        }

        return new HistoryCommentEditsResult(batch.Done, batch.Same, batch.Skipped, batch.Failed);
    }

    public async Task<Result<HistoryDeletionsResult>> DeleteCommentsAsync(
        Actor actor, string projectKey, HistoryDeletions deletions, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(deletions);
        var invalid = await CheckAsync(actor, projectKey, deletions.Source, DeletionsPath, deletions.Deletions, HistoryDeletions.MaxDeletions, cancellationToken);
        if (invalid is not null)
        {
            return invalid;
        }

        return await RunDeletionsAsync(
            actor, projectKey, deletions, (scope, deletion, index, token) => new SyncCommentWriter(scope, actor, deletions.Source, time).DeleteAsync(index, deletion, token), cancellationToken);
    }

    private async Task<Result<HistoryDeletionsResult>> RunDeletionsAsync(
        Actor actor,
        string projectKey,
        HistoryDeletions deletions,
        Func<SyncRowScope, HistoryDeletion, int, CancellationToken, Task<SyncOutcome<HistoryTargetRef, HistoryTargetRef>>> run,
        CancellationToken cancellationToken)
    {
        var batch = new SyncBatch<HistoryTargetRef, HistoryTargetRef>();
        for (var index = 0; index < deletions.Deletions.Count; index++)
        {
            var (position, deletion) = (index, deletions.Deletions[index]);
            var row = await RunRowAsync(
                actor, projectKey, deletions.Source, (scope, token) => run(scope, deletion, position, token), cancellationToken);
            if (row.Failure is { } failure)
            {
                return failure;
            }

            batch.Add(deletion.ExternalId, row.Value);
        }

        return new HistoryDeletionsResult(batch.Done, batch.Same, batch.Skipped, batch.Failed);
    }

    /// <summary>
    /// 請求本身的檢查：先確認權限與封存（和歷史匯入同一個順序，沒權限的人不會從「來源不合格」得到任何資訊），再看來源與筆數。
    /// </summary>
    private async Task<Failure?> CheckAsync<TRow>(
        Actor actor, string projectKey, string? source, string path, IReadOnlyList<TRow>? rows, int max, CancellationToken cancellationToken)
    {
        var opened = await SyncRowScope.OpenAsync(contexts, cache, actor, projectKey, source ?? string.Empty, cancellationToken);
        if (opened.Failure is { } denied)
        {
            return denied;
        }

        await opened.Value.DisposeAsync();

        if (HistoryRules.CheckSource(source) is { } invalidSource)
        {
            return invalidSource;
        }

        if (rows is null or { Count: 0 } || rows.Count > max)
        {
            return HistoryRules.CountProblem(path, max, rows?.Count ?? 0);
        }

        return HistoryRules.EmptyRowProblem(path, rows);
    }

    /// <summary>一筆：自己的交易，被選為互鎖的犧牲者時整筆重做一次（和一般的修改一樣）。</summary>
    private async Task<Result<SyncOutcome<TDone, TSame>>> RunRowAsync<TDone, TSame>(
        Actor actor,
        string projectKey,
        string source,
        Func<SyncRowScope, CancellationToken, Task<SyncOutcome<TDone, TSame>>> run,
        CancellationToken cancellationToken) =>
        await DeadlockRetry.OnceAsync<Result<SyncOutcome<TDone, TSame>>>(async () =>
        {
            // 做到一半專案被封存或權限被收走時，這一筆開不了：整個請求回那個失敗，前面做完的已經提交。
            var opened = await SyncRowScope.OpenAsync(contexts, cache, actor, projectKey, source, cancellationToken);
            if (opened.Failure is { } failure)
            {
                return failure;
            }

            await using var scope = opened.Value;
            return await run(scope, cancellationToken);
        });
}
