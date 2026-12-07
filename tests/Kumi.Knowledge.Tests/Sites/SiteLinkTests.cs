using Kumi.Abstractions;
using Kumi.Identity;
using Kumi.Work;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>專案與項目的連結：權限、看不到的不列、冪等、封存、上限、項目清單的排序與 50 個上限。</summary>
[TestFixture]
public sealed class SiteLinkTests
{
    private KnowledgeTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await KnowledgeTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private static readonly IReadOnlyList<string> Updater = [WorkPermissions.ItemRead, WorkPermissions.ItemUpdate];

    private Guid GrantProject(Org org, Actor actor, string key, IReadOnlyList<string> permissions, bool archived = false)
    {
        var id = Guid.NewGuid();
        _host.Work.Grant(org.Id, actor.PersonId, id, key, permissions, archived);
        return id;
    }

    [Test]
    public async Task LinkProjectAsync_ProjectManager_LinksAndIsIdempotent()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        GrantProject(org, member, "WEB", FakeWorkAccessQueries.ManagerPermissions);
        _host.Clock.Advance(TimeSpan.FromMinutes(3));

        // Act
        var first = (await _host.Sites.LinkProjectAsync(member, site.Site.Number, "web", CancellationToken.None)).Succeeded();
        var again = (await _host.Sites.LinkProjectAsync(member, site.Site.Number, "WEB", CancellationToken.None)).Succeeded();

        // Assert：連結不算網站的修改。
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first.Projects.Select(p => (p.Key, p.IsArchived, p.CanUnlink)), Is.EqualTo(new[] { ("WEB", false, true) }));
            Assert.That(again.Projects, Has.Count.EqualTo(1));
            Assert.That(first.Site.UpdatedAt, Is.EqualTo(site.Site.UpdatedAt));
        }
    }

    [Test]
    public async Task LinkProjectAsync_WithoutManageOrNotVisible_IsRefused()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        GrantProject(org, member, "WEB", FakeWorkAccessQueries.EditorPermissions);

        // Act
        var viewer = await _host.Sites.LinkProjectAsync(member, site.Site.Number, "WEB", CancellationToken.None);
        var unknown = await _host.Sites.LinkProjectAsync(member, site.Site.Number, "NOPE", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(viewer.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.Forbidden));
            Assert.That(unknown.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.ProjectNotFound));
            Assert.That(unknown.Failure?.Details.Single().Path, Is.EqualTo("projectKey"));
        }
    }

    [Test]
    public async Task LinkProjectAsync_ArchivedProject_StillWorksButArchivedSiteDoesNot()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync();
        var archivedSite = await org.CreateAsync("封存的站");
        GrantProject(org, org.Admin, "OLD", [WorkPermissions.ItemRead, WorkPermissions.ProjectManage], archived: true);
        await _host.Sites.SetArchivedAsync(org.Admin, archivedSite.Site.Number, true, CancellationToken.None);

        // Act
        var linked = (await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "OLD", CancellationToken.None)).Succeeded();
        var onArchivedSite = await _host.Sites.LinkProjectAsync(org.Admin, archivedSite.Site.Number, "OLD", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(linked.Projects.Single().IsArchived, Is.True);
            Assert.That(onArchivedSite.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteArchived));
        }
    }

    [Test]
    public async Task UnlinkProjectAsync_RemovesTheLinkEvenOnAnArchivedSite_AndIsIdempotent()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync();
        GrantProject(org, org.Admin, "WEB", FakeWorkAccessQueries.ManagerPermissions);
        await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "WEB", CancellationToken.None);
        await _host.Sites.SetArchivedAsync(org.Admin, site.Site.Number, true, CancellationToken.None);

        // Act
        var removed = (await _host.Sites.UnlinkProjectAsync(org.Admin, site.Site.Number, "WEB", CancellationToken.None)).Succeeded();
        var again = (await _host.Sites.UnlinkProjectAsync(org.Admin, site.Site.Number, "WEB", CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(removed.Projects, Is.Empty);
            Assert.That(again.Projects, Is.Empty);
        }
    }

    [Test]
    public async Task UnlinkProjectAsync_WithoutManage_IsForbidden()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        var projectId = GrantProject(org, org.Admin, "WEB", FakeWorkAccessQueries.ManagerPermissions);
        await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "WEB", CancellationToken.None);
        _host.Work.Grant(org.Id, member.PersonId, projectId, "WEB", FakeWorkAccessQueries.EditorPermissions);

        // Act
        var result = await _host.Sites.UnlinkProjectAsync(member, site.Site.Number, "WEB", CancellationToken.None);
        var detail = (await _host.Sites.GetAsync(member, site.Site.Number, CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.Forbidden));
            Assert.That(detail.Projects.Single().CanUnlink, Is.False);
        }
    }

    [Test]
    public async Task GetAsync_ProjectTheCallerCannotSee_IsNotListed()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        var projectId = GrantProject(org, org.Admin, "SECRET", FakeWorkAccessQueries.ManagerPermissions);
        await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "SECRET", CancellationToken.None);

        // Act
        var hidden = (await _host.Sites.GetAsync(member, site.Site.Number, CancellationToken.None)).Succeeded();
        _host.Work.Revoke(org.Id, org.Admin.PersonId, projectId);
        var revoked = (await _host.Sites.GetAsync(org.Admin, site.Site.Number, CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(hidden.Projects, Is.Empty);
            Assert.That(revoked.Projects, Is.Empty);
        }
    }

    [Test]
    public async Task LinkAsync_ProjectLimits_AreEnforcedInBothDirections()
    {
        // Arrange
        var org = new Org(_host);
        var crowded = await org.CreateAsync("連很多專案");
        for (var index = 0; index < SiteRules.MaxProjectsPerSite; index++)
        {
            GrantProject(org, org.Admin, $"P{index}", FakeWorkAccessQueries.ManagerPermissions);
            await _host.Sites.LinkProjectAsync(org.Admin, crowded.Site.Number, $"P{index}", CancellationToken.None);
        }

        GrantProject(org, org.Admin, "EXTRA", FakeWorkAccessQueries.ManagerPermissions);
        var busy = new List<SiteDetail>();
        for (var index = 0; index < SiteRules.MaxSitesPerProject; index++)
        {
            busy.Add(await org.CreateAsync($"站 {index}"));
            await _host.Sites.LinkProjectAsync(org.Admin, busy[index].Site.Number, "EXTRA", CancellationToken.None);
        }

        var another = await org.CreateAsync("多一個站");

        // Act
        var siteFull = await _host.Sites.LinkProjectAsync(org.Admin, crowded.Site.Number, "EXTRA", CancellationToken.None);
        var projectFull = await _host.Sites.LinkProjectAsync(org.Admin, another.Site.Number, "EXTRA", CancellationToken.None);
        var existing = await _host.Sites.LinkProjectAsync(org.Admin, crowded.Site.Number, "P0", CancellationToken.None);

        // Assert：已經連著的重送不受上限影響。
        using (Assert.EnterMultipleScope())
        {
            Assert.That(siteFull.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteLinkLimitReached));
            Assert.That(projectFull.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteLinkLimitReached));
            Assert.That(existing.Succeeded, Is.True);
        }
    }

    [Test]
    public async Task LinkItemAsync_UpdaterLinks_AndListsTheItemWithItsFields()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        var projectId = GrantProject(org, member, "OPS", Updater);
        var item = _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 7, assigneeId: member.PersonId);

        // Act
        var linked = (await _host.Sites.LinkItemAsync(member, site.Site.Number, "ops-7", CancellationToken.None)).Succeeded();
        var again = (await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-7", CancellationToken.None)).Succeeded();

        // Assert
        var shown = linked.Items.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(again.ItemCount, Is.EqualTo(1));
            Assert.That(linked.ItemCount, Is.EqualTo(1));
            Assert.That(shown.Key, Is.EqualTo("OPS-7"));
            Assert.That(shown.ProjectKey, Is.EqualTo("OPS"));
            Assert.That(shown.Title, Is.EqualTo(item.Title));
            Assert.That(shown.StateName, Is.EqualTo("待辦"));
            Assert.That(shown.StateCategory, Is.EqualTo("not_started"));
            Assert.That(shown.AssigneeId, Is.EqualTo(member.PersonId));
            Assert.That(shown.CanUnlink, Is.True);
        }
    }

    [Test]
    public async Task LinkItemAsync_UnknownItemWithoutUpdateOrInArchivedProject_IsRefused()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        var readOnly = GrantProject(org, member, "RO", FakeWorkAccessQueries.ViewerPermissions);
        var archived = GrantProject(org, member, "OLD", Updater, archived: true);
        _host.Work.GrantItem(org.Id, member.PersonId, readOnly, "RO", 1);
        _host.Work.GrantItem(org.Id, member.PersonId, archived, "OLD", 1);

        // Act
        var unknown = await _host.Sites.LinkItemAsync(member, site.Site.Number, "RO-99", CancellationToken.None);
        var noUpdate = await _host.Sites.LinkItemAsync(member, site.Site.Number, "RO-1", CancellationToken.None);
        var inArchived = await _host.Sites.LinkItemAsync(member, site.Site.Number, "OLD-1", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(unknown.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteItemNotFound));
            Assert.That(unknown.Failure?.Details.Single().Path, Is.EqualTo("itemKey"));
            Assert.That(noUpdate.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.Forbidden));
            Assert.That(inArchived.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.Forbidden));
        }
    }

    [Test]
    public async Task LinkItemAsync_ArchivedSite_IsRefusedButUnlinkWorks()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        var projectId = GrantProject(org, member, "OPS", Updater);
        _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 1);
        _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 2);
        await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-1", CancellationToken.None);
        await _host.Sites.SetArchivedAsync(member, site.Site.Number, true, CancellationToken.None);

        // Act
        var link = await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-2", CancellationToken.None);
        var unlink = (await _host.Sites.UnlinkItemAsync(member, site.Site.Number, "OPS-1", CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(link.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteArchived));
            Assert.That(unlink.Items, Is.Empty);
        }
    }

    [Test]
    public async Task GetAsync_DeletedAndOutOfScopeItems_AreNotListedOrCounted()
    {
        // Arrange
        var org = new Org(_host);
        var owner = org.Member();
        var ownOnly = org.Member();
        var site = await org.CreateAsync();
        var projectId = GrantProject(org, owner, "OPS", Updater);
        _host.Work.Grant(org.Id, ownOnly.PersonId, projectId, "OPS", Updater);
        var mine = _host.Work.GrantItem(org.Id, owner.PersonId, projectId, "OPS", 1);
        var theirs = _host.Work.GrantItem(org.Id, owner.PersonId, projectId, "OPS", 2);
        var deleted = _host.Work.GrantItem(org.Id, owner.PersonId, projectId, "OPS", 3);
        _host.Work.ShareItem(org.Id, ownOnly.PersonId, mine);
        foreach (var key in new[] { "OPS-1", "OPS-2", "OPS-3" })
        {
            await _host.Sites.LinkItemAsync(owner, site.Site.Number, key, CancellationToken.None);
        }

        _host.Work.DeleteItem(deleted.ItemId);

        // Act
        var all = (await _host.Sites.GetAsync(owner, site.Site.Number, CancellationToken.None)).Succeeded();
        var restricted = (await _host.Sites.GetAsync(ownOnly, site.Site.Number, CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(all.Items.Select(i => i.Key), Is.EquivalentTo(new[] { "OPS-1", "OPS-2" }));
            Assert.That(all.ItemCount, Is.EqualTo(2));
            Assert.That(restricted.Items.Select(i => i.Key), Is.EqualTo(new[] { "OPS-1" }));
            Assert.That(restricted.ItemCount, Is.EqualTo(1));
            Assert.That(theirs.ItemKey, Is.EqualTo("OPS-2"));
        }
    }

    [Test]
    public async Task GetAsync_Items_AreNewestFirstThenByNumber_AndCappedAtFifty()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var site = await org.CreateAsync();
        var projectId = GrantProject(org, member, "OPS", Updater);
        var baseTime = new DateTimeOffset(2026, 11, 1, 0, 0, 0, TimeSpan.Zero);
        var items = new List<VisibleItem>();
        for (var number = 1; number <= SiteRules.ItemsShown + 5; number++)
        {
            // 前兩個同時刻（編號 2 要排在 10 前面，不是字串順序），其餘每個晚一分鐘。
            var updatedAt = number <= 2 ? baseTime.AddDays(10) : baseTime.AddMinutes(number);
            items.Add(_host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", number == 1 ? 10 : number == 10 ? 1 : number, updatedAt));
        }

        await using (var db = await _host.CreateDbContextAsync())
        {
            db.SiteItems.AddRange(items.Select(i => new Persistence.SiteItemRow
            {
                SiteId = site.Site.Id, ItemId = i.ItemId, OrganizationId = org.Id, LinkedAt = baseTime, LinkedBy = member.PersonId,
            }));
            await db.SaveChangesAsync();
        }

        // Act
        var detail = (await _host.Sites.GetAsync(member, site.Site.Number, CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(detail.ItemCount, Is.EqualTo(SiteRules.ItemsShown + 5));
            Assert.That(detail.Items, Has.Count.EqualTo(SiteRules.ItemsShown));
            Assert.That(detail.Items.Take(2).Select(i => i.Key), Is.EqualTo(new[] { "OPS-2", "OPS-10" }));
            Assert.That(detail.Items.Select(i => i.UpdatedAt).Skip(2), Is.Ordered.Descending);
        }
    }

    [Test]
    public async Task LinkItemAsync_ItemAndSiteLimits_AreEnforced()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var projectId = GrantProject(org, member, "OPS", Updater);
        var item = _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 1);
        _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 2);
        for (var index = 0; index < SiteRules.MaxSitesPerItem; index++)
        {
            var site = await org.CreateAsync($"站 {index}");
            await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-1", CancellationToken.None);
        }

        var extra = await org.CreateAsync("多一個站");
        var full = await org.CreateAsync("滿的站");
        await using (var db = await _host.CreateDbContextAsync())
        {
            var now = DateTimeOffset.UtcNow;
            db.SiteItems.AddRange(Enumerable.Range(0, SiteRules.MaxItemsPerSite).Select(_ => new Persistence.SiteItemRow
            {
                SiteId = full.Site.Id, ItemId = Guid.NewGuid(), OrganizationId = org.Id, LinkedAt = now, LinkedBy = member.PersonId,
            }));
            await db.SaveChangesAsync();
        }

        // Act
        var itemFull = await _host.Sites.LinkItemAsync(member, extra.Site.Number, "OPS-1", CancellationToken.None);
        var siteFull = await _host.Sites.LinkItemAsync(member, full.Site.Number, "OPS-2", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(itemFull.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteLinkLimitReached));
            Assert.That(siteFull.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteLinkLimitReached));
            Assert.That(item.ItemKey, Is.EqualTo("OPS-1"));
        }
    }

    [Test]
    public async Task ListForProjectAsync_ListsLinkedSitesByNameIncludingArchived()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        GrantProject(org, member, "WEB", FakeWorkAccessQueries.ManagerPermissions);
        var b = await org.CreateAsync("乙站");
        var a = await org.CreateAsync("甲站");
        await org.CreateAsync("沒連的站");
        foreach (var site in new[] { b, a })
        {
            await _host.Sites.LinkProjectAsync(member, site.Site.Number, "WEB", CancellationToken.None);
        }

        await _host.Sites.SetArchivedAsync(member, b.Site.Number, true, CancellationToken.None);

        // Act
        var sites = (await _host.Sites.ListForProjectAsync(member, "WEB", CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(sites.Select(s => s.Name), Is.EqualTo(new[] { "乙站", "甲站" }));
            Assert.That(sites.Single(s => s.Name == "乙站").ArchivedAt, Is.Not.Null);
        }
    }

    [Test]
    public async Task ListForProjectAsync_UnknownProjectIsNotFound_AndGuestGetsAnEmptyList()
    {
        // Arrange
        var org = new Org(_host);
        var guest = org.Guest();
        GrantProject(org, guest, "WEB", FakeWorkAccessQueries.ViewerPermissions);
        GrantProject(org, org.Admin, "WEB", FakeWorkAccessQueries.ManagerPermissions);
        var site = await org.CreateAsync();
        await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "WEB", CancellationToken.None);

        // Act
        var unknown = await _host.Sites.ListForProjectAsync(org.Admin, "NOPE", CancellationToken.None);
        var asGuest = (await _host.Sites.ListForProjectAsync(guest, "WEB", CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(unknown.Failure?.Code, Is.EqualTo(WorkErrorCodes.ProjectNotFound));
            Assert.That(unknown.Failure?.Kind, Is.EqualTo(FailureKind.NotFound));
            Assert.That(asGuest, Is.Empty);
        }
    }

    [Test]
    public async Task ListForItemAsync_ListsLinkedSites_AndHiddenItemIsNotFound()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var other = org.Member();
        var projectId = GrantProject(org, member, "OPS", Updater);
        var item = _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 1);
        var site = await org.CreateAsync("官網");
        await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-1", CancellationToken.None);

        // Act
        var sites = (await _host.Sites.ListForItemAsync(member, "OPS-1", CancellationToken.None)).Succeeded();
        var hidden = await _host.Sites.ListForItemAsync(other, "OPS-1", CancellationToken.None);
        _host.Work.DeleteItem(item.ItemId);
        var deleted = await _host.Sites.ListForItemAsync(member, "OPS-1", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(sites.Select(s => s.Name), Is.EqualTo(new[] { "官網" }));
            Assert.That(hidden.Failure?.Code, Is.EqualTo(WorkErrorCodes.ItemNotFound));
            Assert.That(deleted.Failure?.Code, Is.EqualTo(WorkErrorCodes.ItemNotFound));
        }
    }

    [Test]
    public async Task ListForItemAsync_Guest_GetsAnEmptyListWhenTheItemIsVisible()
    {
        // Arrange
        var org = new Org(_host);
        var guest = org.Guest();
        var projectId = GrantProject(org, guest, "OPS", Updater);
        _host.Work.GrantItem(org.Id, guest.PersonId, projectId, "OPS", 1);

        // Act
        var sites = (await _host.Sites.ListForItemAsync(guest, "OPS-1", CancellationToken.None)).Succeeded();

        // Assert
        Assert.That(sites, Is.Empty);
    }
}
