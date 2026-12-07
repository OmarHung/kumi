using Kumi.Abstractions;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Ai.Tests.Actions.Sites;

/// <summary>網站服務的假物件：現有的網站由測試放，記下每一次寫入的呼叫與參數。</summary>
internal sealed class RecordingSites : ISiteService
{
    private readonly List<SiteDetail> _sites = [];
    private readonly HashSet<(long Site, string Item)> _itemLinks = [];
    private long _next = 100;

    public List<string> Calls { get; } = [];

    public List<SitePatch> Patches { get; } = [];

    public List<NewSite> Created { get; } = [];

    /// <summary>設了就讓每一次寫入回這個失敗（模擬網站服務拒絕）。</summary>
    public Failure? RejectWith { get; set; }

    /// <summary>設了就只讓第 N 次（從 0 起）寫入失敗。</summary>
    public int? RejectCall { get; set; }

    public SiteDetail Add(long number, string name, string? description = null, long revision = 0, bool archived = false, params string[] projectKeys)
    {
        var summary = new SiteSummary(
            Guid.NewGuid(), number, name, null, archived ? DateTimeOffset.UnixEpoch : null, DateTimeOffset.UnixEpoch, Guid.Empty, DateTimeOffset.UnixEpoch, Guid.Empty);
        var detail = new SiteDetail(
            summary, description, revision, null, null, [.. projectKeys.Select(k => new SiteProjectLink(k, k, false, true))], [], 0);
        _sites.Add(detail);
        return detail;
    }

    public void LinkItem(long site, string itemKey) => _itemLinks.Add((site, itemKey.ToUpperInvariant()));

    public Task<Result<IReadOnlyList<SiteListEntry>>> ListAsync(Actor actor, SiteQuery query, CancellationToken cancellationToken) =>
        Task.FromResult<Result<IReadOnlyList<SiteListEntry>>>(
            _sites
                .Where(s => query.Search is null || s.Site.Name.Contains(query.Search, StringComparison.OrdinalIgnoreCase))
                .Select(s => new SiteListEntry(s.Site, []))
                .ToList());

    public Task<Result<SiteDetail>> GetAsync(Actor actor, long number, CancellationToken cancellationToken) =>
        Task.FromResult<Result<SiteDetail>>(
            _sites.FirstOrDefault(s => s.Site.Number == number) is { } found
                ? found
                : new Failure(FailureKind.NotFound, KnowledgeErrorCodes.SiteNotFound, "找不到網站。"));

    public Task<Result<SiteDetail>> CreateAsync(Actor actor, NewSite site, CancellationToken cancellationToken)
    {
        if (Reject("create") is { } failure)
        {
            return Task.FromResult<Result<SiteDetail>>(failure);
        }

        Created.Add(site);
        return Task.FromResult<Result<SiteDetail>>(Add(_next++, site.Name, site.Description));
    }

    public Task<Result<SiteDetail>> UpdateAsync(Actor actor, long number, SitePatch patch, CancellationToken cancellationToken)
    {
        Patches.Add(patch);
        return Write($"update:{number}", number);
    }

    public Task<Result<SiteDetail>> SetArchivedAsync(Actor actor, long number, bool archived, CancellationToken cancellationToken) =>
        Write($"{(archived ? "archive" : "unarchive")}:{number}", number);

    public Task<Result<SiteDetail>> LinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken) =>
        Write($"link_project:{number}:{projectKey}", number);

    public Task<Result<SiteDetail>> UnlinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken) =>
        Write($"unlink_project:{number}:{projectKey}", number);

    public Task<Result<SiteDetail>> LinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken) =>
        Write($"link_item:{number}:{itemKey}", number);

    public Task<Result<SiteDetail>> UnlinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken) =>
        Write($"unlink_item:{number}:{itemKey}", number);

    public Task<Result<IReadOnlyList<SiteSummary>>> ListForProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<Result<IReadOnlyList<SiteSummary>>> ListForItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken) =>
        Task.FromResult<Result<IReadOnlyList<SiteSummary>>>(
            _sites.Where(s => _itemLinks.Contains((s.Site.Number, itemKey.ToUpperInvariant()))).Select(s => s.Site).ToList());

    private Task<Result<SiteDetail>> Write(string call, long number) =>
        Task.FromResult<Result<SiteDetail>>(Reject(call) is { } failure ? failure : _sites.First(s => s.Site.Number == number));

    private Failure? Reject(string call)
    {
        var index = Calls.Count;
        Calls.Add(call);
        return RejectWith is { } failure && (RejectCall is null || RejectCall == index) ? failure : null;
    }
}

/// <summary>工作引擎的假物件：專案與項目由測試放，其餘的方法這個測試用不到。</summary>
internal sealed class FakeSiteWork : IWorkAccessQueries
{
    public static readonly IReadOnlyList<string> Manager = [WorkPermissions.ItemRead, WorkPermissions.ItemUpdate, WorkPermissions.ProjectManage];

    private readonly Dictionary<string, ProjectAccessSummary> _projects = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, ItemReference> _items = new(StringComparer.OrdinalIgnoreCase);

    public void AddProject(string key, IReadOnlyList<string> permissions, bool archived = false) =>
        _projects[key] = new ProjectAccessSummary(Guid.NewGuid(), key, key, archived, permissions);

    public void AddItem(string projectKey, string itemKey, string title) =>
        _items[itemKey] = new ItemReference(_projects[projectKey].ProjectId, projectKey, Guid.NewGuid(), itemKey, title);

    public Task<ProjectAccessSummary?> FindVisibleProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken) =>
        Task.FromResult(_projects.GetValueOrDefault(projectKey));

    public Task<IReadOnlyDictionary<Guid, ProjectAccessSummary>> FindVisibleProjectsAsync(
        Actor actor, IReadOnlyCollection<Guid> projectIds, CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyDictionary<Guid, ProjectAccessSummary>>(
            _projects.Values.Where(p => projectIds.Contains(p.ProjectId)).ToDictionary(p => p.ProjectId));

    public Task<Result<ItemReference>> ResolveItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken) =>
        Task.FromResult<Result<ItemReference>>(
            _items.GetValueOrDefault(itemKey) is { } item ? item : new Failure(FailureKind.NotFound, WorkErrorCodes.ItemNotFound, "找不到項目。"));

    public Task<IReadOnlySet<Guid>> FilterReadersAsync(Guid organizationId, Guid projectId, IReadOnlyCollection<Guid> personIds, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> ReadableProjectIdsAsync(Actor actor, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> FilterItemReadersAsync(
        Guid organizationId, Guid projectId, ItemOwnership item, IReadOnlyCollection<Guid> personIds, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> ReadableItemIdsAsync(Actor actor, IReadOnlyCollection<Guid> itemIds, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> OwnOnlyProjectIdsAsync(Actor actor, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task<IReadOnlyDictionary<Guid, ProjectAccessSummary>> VisibleProjectsAsync(Actor actor, CancellationToken cancellationToken) =>
        throw new NotSupportedException();
}
