using System.Collections.Concurrent;
using Kumi.Abstractions;
using Kumi.Knowledge;

namespace Kumi.Api.Tests.Support;

/// <summary>網站的假資料：全是固定的值，形狀測試才能整份比對。</summary>
internal static class SiteSamples
{
    public static readonly Guid SiteId = Guid.Parse("0190a000-0000-7000-8000-0000000000e1");
    public static readonly Guid ProjectId = Guid.Parse("0190a000-0000-7000-8000-0000000000e2");
    public static readonly DateTimeOffset At = new(2026, 12, 7, 3, 0, 0, TimeSpan.Zero);

    public static SiteSummary Summary(long number = 12, string name = "Example 官網", string? url = "https://example.com", bool archived = false) =>
        new(SiteId, number, name, url, archived ? At.AddDays(1) : null, At, TestUsers.Owner.PersonId, At.AddHours(1), TestUsers.Member.PersonId);

    public static SiteDetail Detail(long number = 12) =>
        new(
            Summary(number),
            "## 主機\n- 位址 example.com",
            3,
            At.AddHours(2),
            TestUsers.Member.PersonId,
            [new SiteProjectLink("WEB", "Example 網站", false, CanUnlink: true)],
            [new SiteItemLink("OPS-7", "OPS", "換憑證", "doing", "進行中", "in_progress", TestUsers.Member.PersonId, At.AddHours(3), CanUnlink: false)],
            ItemCount: 9);

    public static SiteListEntry Entry() =>
        new(Summary(), [new SiteProjectRef("WEB", "Example 網站", IsArchived: false)]);
}

internal sealed class FakeSiteService : ISiteService
{
    private readonly ConcurrentQueue<(string Name, object[] Arguments)> _calls = new();

    public Func<Actor, SiteQuery, Result<IReadOnlyList<SiteListEntry>>> OnList { get; set; } =
        (_, _) => new List<SiteListEntry> { SiteSamples.Entry() };

    public Func<Actor, long, Result<SiteDetail>> OnGet { get; set; } = (_, number) => SiteSamples.Detail(number);

    public Func<Actor, NewSite, Result<SiteDetail>> OnCreate { get; set; } =
        (_, site) => SiteSamples.Detail(13) with { Site = SiteSamples.Summary(13, site.Name, site.Url) };

    public Func<Actor, long, SitePatch, Result<SiteDetail>> OnUpdate { get; set; } = (_, number, _) => SiteSamples.Detail(number);

    public Func<Actor, long, bool, Result<SiteDetail>> OnArchive { get; set; } = (_, number, _) => SiteSamples.Detail(number);

    public Func<Actor, long, Result<SiteDetail>> OnLink { get; set; } = (_, number) => SiteSamples.Detail(number);

    public Func<Actor, Result<IReadOnlyList<SiteSummary>>> OnListFor { get; set; } =
        _ => new List<SiteSummary> { SiteSamples.Summary() };

    public Func<Actor, long, Result<IReadOnlyList<Guid>>> OnLinkedItemIds { get; set; } =
        (_, _) => new List<Guid>();

    public Func<Actor, string, Result<IReadOnlyList<ItemSites>>> OnListItemSites { get; set; } =
        (_, _) => new List<ItemSites>();

    public IReadOnlyList<(string Name, object[] Arguments)> Calls => _calls.ToArray();

    public Task<Result<IReadOnlyList<SiteListEntry>>> ListAsync(Actor actor, SiteQuery query, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(ListAsync), [query]));
        return Task.FromResult(OnList(actor, query));
    }

    public Task<Result<SiteDetail>> GetAsync(Actor actor, long number, CancellationToken cancellationToken) =>
        Task.FromResult(OnGet(actor, number));

    public Task<Result<SiteDetail>> CreateAsync(Actor actor, NewSite site, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(CreateAsync), [site]));
        return Task.FromResult(OnCreate(actor, site));
    }

    public Task<Result<SiteDetail>> UpdateAsync(Actor actor, long number, SitePatch patch, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(UpdateAsync), [number, patch]));
        return Task.FromResult(OnUpdate(actor, number, patch));
    }

    public Task<Result<SiteDetail>> SetArchivedAsync(Actor actor, long number, bool archived, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(SetArchivedAsync), [number, archived]));
        return Task.FromResult(OnArchive(actor, number, archived));
    }

    public Task<Result<SiteDetail>> LinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(LinkProjectAsync), [number, projectKey]));
        return Task.FromResult(OnLink(actor, number));
    }

    public Task<Result<SiteDetail>> UnlinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(UnlinkProjectAsync), [number, projectKey]));
        return Task.FromResult(OnLink(actor, number));
    }

    public Task<Result<SiteDetail>> LinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(LinkItemAsync), [number, itemKey]));
        return Task.FromResult(OnLink(actor, number));
    }

    public Task<Result<SiteDetail>> UnlinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(UnlinkItemAsync), [number, itemKey]));
        return Task.FromResult(OnLink(actor, number));
    }

    public Task<Result<IReadOnlyList<SiteSummary>>> ListForProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(ListForProjectAsync), [projectKey]));
        return Task.FromResult(OnListFor(actor));
    }

    public Task<Result<IReadOnlyList<SiteSummary>>> ListForItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(ListForItemAsync), [itemKey]));
        return Task.FromResult(OnListFor(actor));
    }

    public Task<Result<IReadOnlyList<Guid>>> LinkedItemIdsAsync(Actor actor, long number, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(LinkedItemIdsAsync), [number]));
        return Task.FromResult(OnLinkedItemIds(actor, number));
    }

    public Task<Result<IReadOnlyList<ItemSites>>> ListForProjectItemsAsync(Actor actor, string projectKey, CancellationToken cancellationToken)
    {
        _calls.Enqueue((nameof(ListForProjectItemsAsync), [projectKey]));
        return Task.FromResult(OnListItemSites(actor, projectKey));
    }
}
