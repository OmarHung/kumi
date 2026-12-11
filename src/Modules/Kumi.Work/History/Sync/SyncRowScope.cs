using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Kumi.Abstractions;
using Kumi.Work.Access;
using Kumi.Work.Blueprints;
using Kumi.Work.Persistence;

namespace Kumi.Work.History.Sync;

/// <summary>
/// 一筆同步的執行環境：自己的 DbContext 與交易（一筆失敗不影響前面已經做完的），開頭先做歷史匯入的共同步驟
/// （同來源互斥、專案共用鎖、project.manage、封存的專案擋下）。每一筆都重做一次：做到一半專案被封存、藍圖被改時，這一筆照最新的判斷。
/// </summary>
internal sealed class SyncRowScope : IAsyncDisposable
{
    private readonly IDbContextTransaction _transaction;

    private SyncRowScope(WorkDbContext db, IDbContextTransaction transaction, ProjectAccess access)
    {
        Db = db;
        _transaction = transaction;
        Access = access;
    }

    public WorkDbContext Db { get; }

    public ProjectAccess Access { get; }

    public static async Task<Result<SyncRowScope>> OpenAsync(
        IDbContextFactory<WorkDbContext> contexts, BlueprintCache cache, Actor actor, string projectKey, string source, CancellationToken cancellationToken)
    {
        var db = await contexts.CreateDbContextAsync(cancellationToken);
        try
        {
            var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            var opened = await HistoryRefs.OpenForWriteAsync(db, cache, actor, projectKey, source, cancellationToken);
            if (opened.Failure is { } denied)
            {
                await transaction.DisposeAsync();
                await db.DisposeAsync();
                return denied;
            }

            return new SyncRowScope(db, transaction, opened.Value);
        }
        catch
        {
            await db.DisposeAsync();
            throw;
        }
    }

    public async Task SaveAndCommitAsync(CancellationToken cancellationToken)
    {
        await Db.SaveChangesAsync(cancellationToken);
        await _transaction.CommitAsync(cancellationToken);
    }

    public async ValueTask DisposeAsync()
    {
        await _transaction.DisposeAsync();
        await Db.DisposeAsync();
    }
}
