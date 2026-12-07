using Kumi.Identity;
using Kumi.Knowledge;

namespace Kumi.Api.Endpoints;

/// <summary>網站在 API 上的形狀（web/src/api/siteTypes.ts 就是合約）。人一律帶顯示名稱，網頁不必另外查。</summary>
internal sealed record SiteRefData(long Number, string Name, string? Url, DateTimeOffset? ArchivedAt)
{
    public static SiteRefData From(SiteSummary site) => new(site.Number, site.Name, site.Url, site.ArchivedAt);
}

internal sealed record SiteProjectRefData(string Key, string Name, bool IsArchived);

internal sealed record ItemSitesData(string ItemKey, IReadOnlyList<SiteRefData> Sites)
{
    public static ItemSitesData From(ItemSites item) => new(item.ItemKey, [.. item.Sites.Select(SiteRefData.From)]);
}

internal sealed record SiteListEntryData(
    long Number,
    string Name,
    string? Url,
    DateTimeOffset? ArchivedAt,
    DateTimeOffset UpdatedAt,
    PersonReference UpdatedBy,
    IReadOnlyList<SiteProjectRefData> Projects,
    string? Snippet)
{
    public static SiteListEntryData From(SiteListEntry entry, PeopleNames names) => new(
        entry.Site.Number,
        entry.Site.Name,
        entry.Site.Url,
        entry.Site.ArchivedAt,
        entry.Site.UpdatedAt,
        names.Reference(entry.Site.UpdatedBy),
        [.. entry.Projects.Select(p => new SiteProjectRefData(p.Key, p.Name, p.IsArchived))],
        entry.Snippet);
}

internal sealed record SiteProjectLinkData(string Key, string Name, bool IsArchived, bool CanUnlink);

internal sealed record SiteItemLinkData(
    string Key,
    string ProjectKey,
    string Title,
    string State,
    string StateName,
    string StateCategory,
    PersonReference? Assignee,
    DateTimeOffset UpdatedAt,
    bool CanUnlink);

internal sealed record SiteData(
    long Number,
    string Name,
    string? Url,
    DateTimeOffset? ArchivedAt,
    DateTimeOffset CreatedAt,
    PersonReference CreatedBy,
    DateTimeOffset UpdatedAt,
    PersonReference UpdatedBy,
    string? Description,
    long DescriptionRevision,
    DateTimeOffset? DescriptionUpdatedAt,
    PersonReference? DescriptionUpdatedBy,
    IReadOnlyList<SiteProjectLinkData> Projects,
    IReadOnlyList<SiteItemLinkData> Items,
    int ItemCount)
{
    public static async Task<SiteData> FromAsync(
        SiteDetail detail, IPeopleDirectory people, Guid organizationId, CancellationToken cancellationToken)
    {
        var site = detail.Site;
        IEnumerable<Guid> ids = [site.CreatedBy, site.UpdatedBy];
        ids = ids.Concat(detail.Items.Where(i => i.AssigneeId is not null).Select(i => i.AssigneeId!.Value));
        if (detail.DescriptionUpdatedBy is { } descriptionBy)
        {
            ids = ids.Append(descriptionBy);
        }

        var names = await PeopleNames.LookupAsync(people, organizationId, ids, cancellationToken);
        return new SiteData(
            site.Number,
            site.Name,
            site.Url,
            site.ArchivedAt,
            site.CreatedAt,
            names.Reference(site.CreatedBy),
            site.UpdatedAt,
            names.Reference(site.UpdatedBy),
            detail.Description,
            detail.DescriptionRevision,
            detail.DescriptionUpdatedAt,
            detail.DescriptionUpdatedBy is { } by ? names.Reference(by) : null,
            [.. detail.Projects.Select(p => new SiteProjectLinkData(p.Key, p.Name, p.IsArchived, p.CanUnlink))],
            [.. detail.Items.Select(i => new SiteItemLinkData(
                i.Key,
                i.ProjectKey,
                i.Title,
                i.State,
                i.StateName,
                i.StateCategory,
                i.AssigneeId is { } assignee ? names.Reference(assignee) : null,
                i.UpdatedAt,
                i.CanUnlink))],
            detail.ItemCount);
    }
}
