using Microsoft.EntityFrameworkCore;
using Kumi.Abstractions;
using Kumi.Identity.Persistence;
using Kumi.Identity.Sessions;

namespace Kumi.Identity;

/// <summary>
/// 介面語系的設定。不是安全性的設定，所以不寫稽核紀錄。
/// 帳號資料（含語言偏好）在工作階段的快取裡，寫完要清掉，下一個請求才讀得到新值。
/// </summary>
internal sealed class LocaleSettings(IDbContextFactory<IdentityDbContext> contexts, SessionCache cache) : ILocaleSettings
{
    private const string PersonPath = "locale";
    private const string OrganizationPath = "defaultLocale";

    public async Task<Result<Unit>> SetPersonPreferenceAsync(Actor actor, string? locale, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (locale is not null && !Locales.IsSupported(locale))
        {
            return Unsupported(PersonPath);
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var updated = await db.People
            .Where(p => p.Id == actor.PersonId && p.OrganizationId == actor.OrganizationId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(p => p.Locale, locale), cancellationToken);
        if (updated == 0)
        {
            return new Failure(FailureKind.NotFound, IdentityErrorCodes.NotFound, "組織裡找不到這個人。");
        }

        await ForgetAsync(db, actor, cancellationToken);
        return Unit.Value;
    }

    public async Task<Result<OrganizationProfile>> GetOrganizationAsync(Actor actor, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        await using var db = await contexts.CreateDbContextAsync(cancellationToken);

        // 要是這個組織裡的人才讀得到：只看 Actor 的組織編號，不收別的參數，不會有讀到別的組織的路。
        var organization = await db.Organizations.AsNoTracking()
            .SingleOrDefaultAsync(o => o.Id == actor.OrganizationId, cancellationToken);
        return organization is null ? OrganizationNotFound() : ProfileOf(organization);
    }

    public async Task<Result<OrganizationProfile>> SetOrganizationDefaultLocaleAsync(
        Actor actor, string locale, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);

        const string notAdmin = "只有組織的擁有者或管理員可以設定組織的預設語言。";
        if (!actor.IsOrganizationAdmin)
        {
            return new Failure(FailureKind.Forbidden, IdentityErrorCodes.Forbidden, notAdmin);
        }

        await using var db = await contexts.CreateDbContextAsync(cancellationToken);

        // Actor 分不出擁有者與管理員，也不知道他現在還在不在、有沒有被停用，所以查資料庫（和職稱的設定同一套）。
        var actorIsAdmin = await (
            from p in db.People
            join a in db.Accounts on p.Id equals a.PersonId
            where p.Id == actor.PersonId && p.OrganizationId == actor.OrganizationId && a.DisabledAt == null
                && (p.Role == OrganizationRole.Owner || p.Role == OrganizationRole.Admin)
            select p.Id).AnyAsync(cancellationToken);
        if (!actorIsAdmin)
        {
            return new Failure(FailureKind.Forbidden, IdentityErrorCodes.Forbidden, notAdmin);
        }

        if (!Locales.IsSupported(locale))
        {
            return Unsupported(OrganizationPath);
        }

        var updated = await db.Organizations
            .Where(o => o.Id == actor.OrganizationId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(o => o.DefaultLocale, locale), cancellationToken);
        if (updated == 0)
        {
            return OrganizationNotFound();
        }

        await ForgetAsync(db, actor, cancellationToken);
        return await GetOrganizationAsync(actor, cancellationToken);
    }

    public async Task<string> ResolveForPersonAsync(Guid organizationId, Guid personId, CancellationToken cancellationToken)
    {
        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var organization = await db.Organizations.AsNoTracking()
            .SingleOrDefaultAsync(o => o.Id == organizationId, cancellationToken);
        if (organization is null)
        {
            return Locales.Source;
        }

        var person = await db.People.AsNoTracking()
            .SingleOrDefaultAsync(p => p.Id == personId && p.OrganizationId == organizationId, cancellationToken);
        return (person is null ? null : LocaleRules.PreferenceOf(person)) ?? LocaleRules.OrganizationLocaleOf(organization);
    }

    /// <summary>寫進資料庫（已提交）之後才清：在這之前開始的查詢可能讀到舊值，又存回快取。</summary>
    private async Task ForgetAsync(IdentityDbContext db, Actor actor, CancellationToken cancellationToken)
    {
        var accountId = await db.Accounts
            .Where(a => a.PersonId == actor.PersonId && a.OrganizationId == actor.OrganizationId)
            .Select(a => (Guid?)a.Id)
            .SingleOrDefaultAsync(cancellationToken);
        if (accountId is { } id)
        {
            cache.Forget(id);
        }
    }

    private static OrganizationProfile ProfileOf(OrganizationRow organization) =>
        new(organization.Id, organization.Name, organization.TimeZone, LocaleRules.OrganizationLocaleOf(organization));

    private static Failure OrganizationNotFound() =>
        new(FailureKind.NotFound, IdentityErrorCodes.NotFound, "找不到這個組織。");

    private static Failure Unsupported(string path) =>
        new(FailureKind.Invalid, IdentityErrorCodes.LocaleUnsupported, "不支援這個語言。")
        {
            Details = [new(IdentityErrorCodes.LocaleUnsupported, path, "不支援這個語言。")],
        };
}
