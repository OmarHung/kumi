using Microsoft.EntityFrameworkCore;
using Npgsql;
using Kumi.Abstractions;
using Kumi.Knowledge.Common;
using Kumi.Knowledge.Persistence;

namespace Kumi.Knowledge.Sites;

internal sealed partial class SiteService
{
    public async Task<Result<SiteDetail>> CreateAsync(Actor actor, NewSite site, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(site);

        // 權限先於內容的檢查：沒有權限的人不該靠 422 探到什麼。
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return KnowledgeFailures.Forbidden("訪客不能新增網站。");
        }

        var checkedSite = SiteChecks.CheckNew(site);
        if (checkedSite.Failure is { } invalid)
        {
            return invalid;
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await KnowledgeLocks.SitesAsync(db, actor.OrganizationId, cancellationToken);
        var name = checkedSite.Value.Name.Value;
        var rejected = await CheckCreatableAsync(db, actor.OrganizationId, name, cancellationToken);
        if (rejected is not null)
        {
            return rejected;
        }

        var now = clock.GetUtcNow();
        var description = checkedSite.Value.Description.Value;
        var row = new SiteRow
        {
            Id = Guid.CreateVersion7(now),
            OrganizationId = actor.OrganizationId,
            Number = (await db.Sites.Where(s => s.OrganizationId == actor.OrganizationId).MaxAsync(s => (long?)s.Number, cancellationToken) ?? 0) + 1,
            Name = name,
            Url = checkedSite.Value.Url.Value,
            Description = description,
            DescriptionRevision = description is null ? 0 : 1,
            DescriptionUpdatedAt = description is null ? null : now,
            DescriptionUpdatedBy = description is null ? null : actor.PersonId,
            CreatedBy = actor.PersonId,
            CreatedAt = now,
            UpdatedBy = actor.PersonId,
            UpdatedAt = now,
        };
        db.Sites.Add(row);
        if (await TrySaveAsync(db, row.Name, cancellationToken) is { } taken)
        {
            return taken;
        }

        await transaction.CommitAsync(cancellationToken);
        return await DetailAsync(db, actor, row, cancellationToken);
    }

    public async Task<Result<SiteDetail>> UpdateAsync(Actor actor, long number, SitePatch patch, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(patch);
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        var checkedPatch = SiteChecks.Check(patch);
        if (checkedPatch.Failure is { } invalid)
        {
            return invalid;
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await KnowledgeLocks.SitesAsync(db, actor.OrganizationId, cancellationToken);
        var row = await FindAsync(db, actor.OrganizationId, number, cancellationToken);
        if (row is null)
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        if (row.ArchivedAt is not null)
        {
            return KnowledgeFailures.SiteArchived(row.Name);
        }

        if (patch.Description.HasValue && patch.ExpectedDescriptionRevision is { } expected && expected != row.DescriptionRevision)
        {
            return KnowledgeFailures.Conflict(
                KnowledgeErrorCodes.SiteDescriptionConflict, "別人先改過這個網站的說明了，請重新載入再改。");
        }

        var updated = Apply(row, checkedPatch.Value, actor, clock.GetUtcNow());
        if (updated == row)
        {
            return await DetailAsync(db, actor, row, cancellationToken);
        }

        if (updated.Name != row.Name
            && await db.Sites.AnyAsync(s => s.OrganizationId == actor.OrganizationId && s.Id != row.Id && s.Name.ToLower() == updated.Name.ToLower(), cancellationToken))
        {
            return NameTaken(updated.Name);
        }

        if (await SaveUpdateAsync(db, updated, cancellationToken) is { } taken)
        {
            return taken;
        }

        await transaction.CommitAsync(cancellationToken);
        return await DetailAsync(db, actor, updated, cancellationToken);
    }

    public async Task<Result<SiteDetail>> SetArchivedAsync(Actor actor, long number, bool archived, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await KnowledgeLocks.SitesAsync(db, actor.OrganizationId, cancellationToken);
        var row = await FindAsync(db, actor.OrganizationId, number, cancellationToken);
        if (row is null)
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        if (archived == (row.ArchivedAt is not null))
        {
            return await DetailAsync(db, actor, row, cancellationToken);
        }

        var now = clock.GetUtcNow();
        var updated = row with
        {
            ArchivedAt = archived ? now : null,
            ArchivedBy = archived ? actor.PersonId : null,
            UpdatedAt = now,
            UpdatedBy = actor.PersonId,
        };
        await SaveUpdateAsync(db, updated, cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return await DetailAsync(db, actor, updated, cancellationToken);
    }

    /// <summary>只換有給、而且真的不一樣的欄位；說明真的改了才加版本。什麼都沒變時回傳原本的那一列。</summary>
    private static SiteRow Apply(SiteRow row, CheckedSite patch, Actor actor, DateTimeOffset now)
    {
        var name = patch.Name.HasValue ? patch.Name.Value : row.Name;
        var url = patch.Url.HasValue ? patch.Url.Value : row.Url;
        var description = patch.Description.HasValue ? patch.Description.Value : row.Description;
        var descriptionChanged = description != row.Description;
        if (name == row.Name && url == row.Url && !descriptionChanged)
        {
            return row;
        }

        return row with
        {
            Name = name,
            Url = url,
            Description = description,
            DescriptionRevision = descriptionChanged ? row.DescriptionRevision + 1 : row.DescriptionRevision,
            DescriptionUpdatedAt = descriptionChanged ? now : row.DescriptionUpdatedAt,
            DescriptionUpdatedBy = descriptionChanged ? actor.PersonId : row.DescriptionUpdatedBy,
            UpdatedAt = now,
            UpdatedBy = actor.PersonId,
        };
    }

    private static async Task<Failure?> CheckCreatableAsync(KnowledgeDbContext db, Guid organizationId, string name, CancellationToken cancellationToken)
    {
        if (await db.Sites.AnyAsync(s => s.OrganizationId == organizationId && s.Name.ToLower() == name.ToLower(), cancellationToken))
        {
            return NameTaken(name);
        }

        return await db.Sites.CountAsync(s => s.OrganizationId == organizationId, cancellationToken) >= SiteRules.MaxSitesPerOrganization
            ? KnowledgeFailures.Conflict(KnowledgeErrorCodes.SiteLimitReached, $"組織最多 {SiteRules.MaxSitesPerOrganization} 個網站（含封存的）。")
            : null;
    }

    private static Failure NameTaken(string name) =>
        new(FailureKind.Conflict, KnowledgeErrorCodes.SiteNameTaken, $"已經有叫「{name}」的網站了（不分大小寫，封存的也算）。")
        {
            Details = [new FailureDetail(KnowledgeErrorCodes.SiteNameTaken, "name", "已經有同名的網站了。")],
        };

    /// <summary>
    /// 一列一列整個換掉：鎖已經排好隊，所以不會蓋掉別人同時的修改。
    /// 唯一索引是最後一道防線（例如別的程序沒走這條路寫入）。
    /// </summary>
    private static async Task<Failure?> SaveUpdateAsync(KnowledgeDbContext db, SiteRow updated, CancellationToken cancellationToken)
    {
        try
        {
            await db.Sites.Where(s => s.OrganizationId == updated.OrganizationId && s.Id == updated.Id)
                .ExecuteUpdateAsync(
                    set => set.SetProperty(s => s.Name, updated.Name)
                        .SetProperty(s => s.Url, updated.Url)
                        .SetProperty(s => s.Description, updated.Description)
                        .SetProperty(s => s.DescriptionRevision, updated.DescriptionRevision)
                        .SetProperty(s => s.DescriptionUpdatedAt, updated.DescriptionUpdatedAt)
                        .SetProperty(s => s.DescriptionUpdatedBy, updated.DescriptionUpdatedBy)
                        .SetProperty(s => s.ArchivedAt, updated.ArchivedAt)
                        .SetProperty(s => s.ArchivedBy, updated.ArchivedBy)
                        .SetProperty(s => s.UpdatedAt, updated.UpdatedAt)
                        .SetProperty(s => s.UpdatedBy, updated.UpdatedBy),
                    cancellationToken);
            return null;
        }
        catch (PostgresException exception) when (IsNameCollision(exception))
        {
            return NameTaken(updated.Name);
        }
    }

    /// <summary>只有同名的唯一索引才是「名稱被用了」；別的唯一索引撞到是程式的錯，照舊丟出去。</summary>
    private static bool IsNameCollision(PostgresException exception) =>
        exception.SqlState == PostgresErrorCodes.UniqueViolation && exception.ConstraintName == KnowledgeDbContext.SiteNameIndex;

    private static async Task<Failure?> TrySaveAsync(KnowledgeDbContext db, string name, CancellationToken cancellationToken)
    {
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return null;
        }
        catch (DbUpdateException exception) when (exception.InnerException is PostgresException inner && IsNameCollision(inner))
        {
            return NameTaken(name);
        }
    }
}
