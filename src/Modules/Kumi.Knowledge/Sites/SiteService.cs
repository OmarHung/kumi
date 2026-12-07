using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Identity;
using Kumi.Knowledge.Common;
using Kumi.Knowledge.Persistence;
using Kumi.Work;

namespace Kumi.Knowledge.Sites;

/// <summary>
/// 網站清單（<see cref="ISiteService"/>）。誰看得到的規則和組織空間一樣（擁有者、管理員、一般成員；訪客與不在組織的人看不到），
/// 專案與項目看不看得到、權限每次問工作引擎。寫入都在 <see cref="KnowledgeLocks.SitesAsync"/> 的鎖裡，分在 Write 與 Links 兩個檔案。
/// </summary>
internal sealed partial class SiteService(
    IDbContextFactory<KnowledgeDbContext> contexts,
    IPeopleDirectory people,
    IWorkAccessQueries work,
    TimeProvider clock) : ISiteService
{
    public async Task<Result<IReadOnlyList<SiteListEntry>>> ListAsync(Actor actor, SiteQuery query, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        ArgumentNullException.ThrowIfNull(query);
        var checkedQuery = SiteChecks.CheckQuery(query);
        if (checkedQuery.Failure is { } invalid)
        {
            return invalid;
        }

        if (!await CanUseAsync(actor, cancellationToken))
        {
            return new List<SiteListEntry>();
        }

        var (search, limit) = checkedQuery.Value;
        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var sites = db.Sites.AsNoTracking().Where(s => s.OrganizationId == actor.OrganizationId);
        if (!query.IncludeArchived)
        {
            sites = sites.Where(s => s.ArchivedAt == null);
        }

        if (search is not null)
        {
            var pattern = $"%{EscapeLike(search)}%";
            sites = sites.Where(s =>
                EF.Functions.ILike(s.Name, pattern, LikeEscape)
                || (s.Url != null && EF.Functions.ILike(s.Url, pattern, LikeEscape))
                || (s.Description != null && EF.Functions.ILike(s.Description, pattern, LikeEscape)));
        }

        var rows = await sites
            .OrderBy(s => s.ArchivedAt != null)
            .ThenBy(s => EF.Functions.Collate(s.Name.ToLower(), "C"))
            .ThenBy(s => s.Number)
            .Take(limit)
            .ToListAsync(cancellationToken);
        return (await EntriesAsync(db, actor, rows, search, cancellationToken)).ToList();
    }

    public async Task<Result<SiteDetail>> GetAsync(Actor actor, long number, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (!await CanUseAsync(actor, cancellationToken))
        {
            return KnowledgeFailures.SiteNotFound(number);
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var row = await FindAsync(db, actor.OrganizationId, number, cancellationToken);
        return row is null ? KnowledgeFailures.SiteNotFound(number) : await DetailAsync(db, actor, row, cancellationToken);
    }

    /// <summary>組織的角色每次問身分模組：擁有者、管理員與一般成員可以用，訪客與已經不在組織的人不行。</summary>
    private async Task<bool> CanUseAsync(Actor actor, CancellationToken cancellationToken)
    {
        var found = await people.FindManyAsync(actor.OrganizationId, [actor.PersonId], cancellationToken);
        return found.TryGetValue(actor.PersonId, out var person) && person.Role != OrganizationRole.Guest;
    }

    private static Task<SiteRow?> FindAsync(KnowledgeDbContext db, Guid organizationId, long number, CancellationToken cancellationToken) =>
        db.Sites.AsNoTracking().SingleOrDefaultAsync(s => s.OrganizationId == organizationId && s.Number == number, cancellationToken);

    private const string LikeEscape = "\\";

    /// <summary>LIKE 的萬用字元與跳脫字元本身都要跳脫，使用者打的 %、_ 才會被當成一般文字比對。</summary>
    private static string EscapeLike(string text) =>
        text.Replace("\\", "\\\\", StringComparison.Ordinal).Replace("%", "\\%", StringComparison.Ordinal).Replace("_", "\\_", StringComparison.Ordinal);
}
