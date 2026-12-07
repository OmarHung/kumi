using Kumi.Abstractions;
using Kumi.Work;

namespace Kumi.Knowledge.Tests;

/// <summary>
/// 測試用的存取查詢：誰在哪個專案有哪些權限由測試設定。知識庫不自己判斷專案的權限，所以不需要真的工作引擎。
/// 只有知識庫用的三個查詢有實作。
/// </summary>
internal sealed class FakeWorkAccessQueries : IWorkAccessQueries
{
    public static readonly IReadOnlyList<string> ViewerPermissions = [WorkPermissions.ItemRead];

    public static readonly IReadOnlyList<string> EditorPermissions =
        [WorkPermissions.ItemRead, WorkPermissions.ItemCreate, WorkPermissions.CommentCreate];

    /// <summary>內建「執行者」：只看得到自己的項目（<c>item.read_own</c>），所以在專案空間是唯讀。</summary>
    public static readonly IReadOnlyList<string> ExecutorPermissions =
    [
        WorkPermissions.ItemReadOwn, WorkPermissions.ItemCreate, WorkPermissions.ItemUpdate,
        WorkPermissions.ItemTransition, WorkPermissions.CommentCreate, WorkPermissions.BlueprintRead,
    ];

    public static readonly IReadOnlyList<string> ManagerPermissions =
        [WorkPermissions.ItemRead, WorkPermissions.ItemCreate, WorkPermissions.CommentCreate, WorkPermissions.ProjectManage];

    private readonly Lock _gate = new();
    private readonly Dictionary<(Guid Organization, Guid Person), Dictionary<Guid, ProjectAccessSummary>> _visible = [];

    /// <summary>這個人看得到這個專案，權限是 <paramref name="permissions"/>（封存的專案由呼叫端自己把權限收斂成唯讀）。</summary>
    public ProjectAccessSummary Grant(
        Guid organizationId, Guid personId, Guid projectId, string key, IReadOnlyList<string> permissions, bool archived = false)
    {
        var summary = new ProjectAccessSummary(projectId, key, $"專案 {key}", archived, permissions);
        lock (_gate)
        {
            if (!_visible.TryGetValue((organizationId, personId), out var projects))
            {
                _visible[(organizationId, personId)] = projects = [];
            }

            projects[projectId] = summary;
        }

        return summary;
    }

    public void Revoke(Guid organizationId, Guid personId, Guid projectId)
    {
        lock (_gate)
        {
            _visible.GetValueOrDefault((organizationId, personId))?.Remove(projectId);
        }
    }

    /// <summary>VisibleProjectsAsync 被呼叫了幾次（替所有看得到的專案算權限，知識庫不該用它）。</summary>
    public int VisibleProjectCalls { get; private set; }

    /// <summary>FindVisibleProjectsAsync 被呼叫了幾次（清單與附件要一次問完、只問用得到的專案）。</summary>
    public int FindVisibleProjectsCalls { get; private set; }

    /// <summary>最近一次 FindVisibleProjectsAsync 問的專案編號。</summary>
    public IReadOnlyList<Guid> LastRequestedProjectIds { get; private set; } = [];

    public Task<IReadOnlyDictionary<Guid, ProjectAccessSummary>> VisibleProjectsAsync(Actor actor, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            VisibleProjectCalls++;
        }

        return Task.FromResult(Snapshot(actor));
    }

    public Task<ProjectAccessSummary?> FindVisibleProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken) =>
        Task.FromResult(
            Snapshot(actor).Values.FirstOrDefault(p => string.Equals(p.Key, projectKey, StringComparison.OrdinalIgnoreCase)));

    public Task<IReadOnlyDictionary<Guid, ProjectAccessSummary>> FindVisibleProjectsAsync(
        Actor actor, IReadOnlyCollection<Guid> projectIds, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            FindVisibleProjectsCalls++;
            LastRequestedProjectIds = [.. projectIds];
        }

        return Task.FromResult<IReadOnlyDictionary<Guid, ProjectAccessSummary>>(
            Snapshot(actor).Where(pair => projectIds.Contains(pair.Key)).ToDictionary());
    }

    private IReadOnlyDictionary<Guid, ProjectAccessSummary> Snapshot(Actor actor)
    {
        lock (_gate)
        {
            return new Dictionary<Guid, ProjectAccessSummary>(_visible.GetValueOrDefault((actor.OrganizationId, actor.PersonId)) ?? []);
        }
    }

    private readonly Dictionary<(Guid Organization, Guid Person), Dictionary<Guid, VisibleItem>> _visibleItems = [];

    /// <summary>這個人看得到這個項目（網站頁用）。項目屬於哪個專案、專案的權限另外用 <see cref="Grant"/> 設定。</summary>
    public VisibleItem GrantItem(
        Guid organizationId, Guid personId, Guid projectId, string projectKey, long number, DateTimeOffset? updatedAt = null, Guid? assigneeId = null)
    {
        var item = new VisibleItem(
            Guid.NewGuid(),
            projectId,
            projectKey,
            $"{projectKey}-{number}",
            $"項目 {projectKey}-{number}",
            "todo",
            "待辦",
            Kumi.Blueprint.Model.StateCategory.NotStarted,
            assigneeId,
            updatedAt ?? new DateTimeOffset(2026, 11, 2, 9, 0, 0, TimeSpan.Zero));
        ShareItem(organizationId, personId, item);
        return item;
    }

    /// <summary>讓另一個人也看得到同一個項目。</summary>
    public void ShareItem(Guid organizationId, Guid personId, VisibleItem item)
    {
        lock (_gate)
        {
            if (!_visibleItems.TryGetValue((organizationId, personId), out var items))
            {
                _visibleItems[(organizationId, personId)] = items = [];
            }

            items[item.ItemId] = item;
        }
    }

    /// <summary>項目刪除了：所有人都看不到。</summary>
    public void DeleteItem(Guid itemId)
    {
        lock (_gate)
        {
            foreach (var items in _visibleItems.Values)
            {
                items.Remove(itemId);
            }
        }
    }

    public Task<Result<ItemReference>> ResolveItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            var found = _visibleItems.GetValueOrDefault((actor.OrganizationId, actor.PersonId))?.Values
                .FirstOrDefault(i => string.Equals(i.ItemKey, itemKey, StringComparison.OrdinalIgnoreCase));
            return Task.FromResult<Result<ItemReference>>(found is null
                ? new Failure(FailureKind.NotFound, WorkErrorCodes.ItemNotFound, "找不到項目。")
                : new ItemReference(found.ProjectId, found.ProjectKey, found.ItemId, found.ItemKey, found.Title));
        }
    }

    public Task<IReadOnlyDictionary<Guid, VisibleItem>> FindVisibleItemsAsync(
        Actor actor, IReadOnlyCollection<Guid> itemIds, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            var items = _visibleItems.GetValueOrDefault((actor.OrganizationId, actor.PersonId)) ?? [];
            return Task.FromResult<IReadOnlyDictionary<Guid, VisibleItem>>(
                itemIds.Where(items.ContainsKey).Distinct().ToDictionary(id => id, id => items[id]));
        }
    }

    public Task<IReadOnlySet<Guid>> FilterReadersAsync(
        Guid organizationId, Guid projectId, IReadOnlyCollection<Guid> personIds, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> ReadableProjectIdsAsync(Actor actor, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> FilterItemReadersAsync(
        Guid organizationId, Guid projectId, ItemOwnership item, IReadOnlyCollection<Guid> personIds, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> ReadableItemIdsAsync(Actor actor, IReadOnlyCollection<Guid> itemIds, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    public Task<IReadOnlySet<Guid>> OwnOnlyProjectIdsAsync(Actor actor, CancellationToken cancellationToken) =>
        throw new NotSupportedException();
}
