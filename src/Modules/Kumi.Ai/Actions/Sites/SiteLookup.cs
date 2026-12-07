using Kumi.Abstractions;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Ai.Actions.Sites;

/// <summary>一個項目與它的專案（讀的當下的權限）。</summary>
internal sealed record ItemTarget(ItemReference Item, ProjectAccessSummary? Project);

/// <summary>建立建議時查現況用的快取：同一份建議裡同一個網站、專案、項目只查一次。找不到一律是 null，由呼叫的人寫成給模型看的問題。</summary>
internal sealed class SiteLookup(ISiteService sites, IWorkAccessQueries work, Actor actor)
{
    private readonly Dictionary<long, SiteDetail?> _sites = [];
    private readonly Dictionary<string, ProjectAccessSummary?> _projects = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, ItemTarget?> _items = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, IReadOnlySet<long>> _itemSites = new(StringComparer.OrdinalIgnoreCase);
    private Dictionary<string, long>? _names;

    public async Task<SiteDetail?> SiteAsync(long number, CancellationToken cancellationToken)
    {
        if (!_sites.TryGetValue(number, out var site))
        {
            var found = await sites.GetAsync(actor, number, cancellationToken);
            site = found.Failure is null ? found.Value : null;
            _sites[number] = site;
        }

        return site;
    }

    /// <summary>組織裡全部的網站（含封存的）：名稱（小寫）對編號，檢查同名用。</summary>
    public async Task<IReadOnlyDictionary<string, long>> NamesAsync(CancellationToken cancellationToken)
    {
        if (_names is null)
        {
            var listed = await sites.ListAsync(actor, new SiteQuery(IncludeArchived: true), cancellationToken);
            _names = listed.Failure is null
                ? listed.Value.GroupBy(e => e.Site.Name.ToLowerInvariant()).ToDictionary(g => g.Key, g => g.First().Site.Number)
                : [];
        }

        return _names;
    }

    public async Task<ProjectAccessSummary?> ProjectAsync(string key, CancellationToken cancellationToken)
    {
        if (!_projects.TryGetValue(key, out var project))
        {
            project = await work.FindVisibleProjectAsync(actor, key, cancellationToken);
            _projects[key] = project;
        }

        return project;
    }

    /// <summary>項目要看得到、沒刪除；專案現在的權限一起帶回來（專案看不到時 <see cref="ItemTarget.Project"/> 是 null）。</summary>
    public async Task<ItemTarget?> ItemAsync(string key, CancellationToken cancellationToken)
    {
        if (_items.TryGetValue(key, out var cached))
        {
            return cached;
        }

        var resolved = await work.ResolveItemAsync(actor, key, cancellationToken);
        ItemTarget? target = null;
        if (resolved.Failure is null)
        {
            var projects = await work.FindVisibleProjectsAsync(actor, [resolved.Value.ProjectId], cancellationToken);
            target = new ItemTarget(resolved.Value, projects.GetValueOrDefault(resolved.Value.ProjectId));
        }

        _items[key] = target;
        return target;
    }

    /// <summary>這個項目現在連著的網站編號。</summary>
    public async Task<IReadOnlySet<long>> SitesOfItemAsync(string itemKey, CancellationToken cancellationToken)
    {
        if (!_itemSites.TryGetValue(itemKey, out var numbers))
        {
            var listed = await sites.ListForItemAsync(actor, itemKey, cancellationToken);
            numbers = listed.Failure is null ? listed.Value.Select(s => s.Number).ToHashSet() : new HashSet<long>();
            _itemSites[itemKey] = numbers;
        }

        return numbers;
    }
}
