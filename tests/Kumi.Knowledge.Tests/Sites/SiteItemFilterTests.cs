using Kumi.Abstractions;
using Kumi.Work;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>項目清單依網站篩選與「網站」欄用的兩個查詢。</summary>
[TestFixture]
public sealed class SiteItemFilterTests
{
    private KnowledgeTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await KnowledgeTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private static readonly IReadOnlyList<string> Updater = [WorkPermissions.ItemRead, WorkPermissions.ItemUpdate];

    private Guid GrantProject(Org org, Actor actor, string key)
    {
        var id = Guid.NewGuid();
        _host.Work.Grant(org.Id, actor.PersonId, id, key, Updater);
        return id;
    }

    [Test]
    public async Task LinkedItemIdsAsync_ReturnsLinkedItemsEvenWhenCallerCannotSeeThem()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var other = org.Member();
        var projectId = GrantProject(org, member, "OPS");
        var item = _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 1);
        var site = await org.CreateAsync();
        await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-1", CancellationToken.None);

        // Act
        var ids = (await _host.Sites.LinkedItemIdsAsync(other, site.Site.Number, CancellationToken.None)).Succeeded();

        // Assert
        Assert.That(ids, Is.EqualTo(new[] { item.ItemId }));
    }

    [Test]
    public async Task LinkedItemIdsAsync_UnknownSiteOrGuest_IsNotFound()
    {
        // Arrange
        var org = new Org(_host);
        var guest = org.Guest();
        var site = await org.CreateAsync();

        // Act
        var unknown = await _host.Sites.LinkedItemIdsAsync(org.Admin, 99999, CancellationToken.None);
        var asGuest = await _host.Sites.LinkedItemIdsAsync(guest, site.Site.Number, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(unknown.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNotFound));
            Assert.That(asGuest.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNotFound));
        }
    }

    [Test]
    public async Task LinkedItemIdsAsync_ArchivedSiteWithNoLinks_IsEmpty()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync();
        await _host.Sites.SetArchivedAsync(org.Admin, site.Site.Number, true, CancellationToken.None);

        // Act
        var ids = (await _host.Sites.LinkedItemIdsAsync(org.Admin, site.Site.Number, CancellationToken.None)).Succeeded();

        // Assert
        Assert.That(ids, Is.Empty);
    }

    [Test]
    public async Task ListForProjectItemsAsync_ListsOnlyVisibleLinkedItemsOfThatProject_SitesByName()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var ops = GrantProject(org, member, "OPS");
        var web = GrantProject(org, member, "WEB");
        _host.Work.GrantItem(org.Id, member.PersonId, ops, "OPS", 1);
        _host.Work.GrantItem(org.Id, member.PersonId, ops, "OPS", 2);
        _host.Work.GrantItem(org.Id, member.PersonId, web, "WEB", 1);
        var b = await org.CreateAsync("B 站");
        var a = await org.CreateAsync("A 站");
        await _host.Sites.LinkItemAsync(member, b.Site.Number, "OPS-1", CancellationToken.None);
        await _host.Sites.LinkItemAsync(member, a.Site.Number, "OPS-1", CancellationToken.None);
        await _host.Sites.LinkItemAsync(member, a.Site.Number, "WEB-1", CancellationToken.None);

        // Act
        var list = (await _host.Sites.ListForProjectItemsAsync(member, "ops", CancellationToken.None)).Succeeded();

        // Assert：OPS-2 沒連網站、WEB-1 在別的專案。
        var only = list.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(only.ItemKey, Is.EqualTo("OPS-1"));
            Assert.That(only.Sites.Select(s => s.Name), Is.EqualTo(new[] { "A 站", "B 站" }));
        }
    }

    [Test]
    public async Task ListForProjectItemsAsync_HidesDeletedAndInvisibleItems()
    {
        // Arrange
        var org = new Org(_host);
        var member = org.Member();
        var projectId = GrantProject(org, member, "OPS");
        var deleted = _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 1);
        _host.Work.GrantItem(org.Id, member.PersonId, projectId, "OPS", 2);
        var site = await org.CreateAsync();
        await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-1", CancellationToken.None);
        await _host.Sites.LinkItemAsync(member, site.Site.Number, "OPS-2", CancellationToken.None);
        _host.Work.DeleteItem(deleted.ItemId);

        // Act
        var list = (await _host.Sites.ListForProjectItemsAsync(member, "OPS", CancellationToken.None)).Succeeded();

        // Assert
        Assert.That(list.Select(i => i.ItemKey), Is.EqualTo(new[] { "OPS-2" }));
    }

    [Test]
    public async Task ListForProjectItemsAsync_UnknownProject_IsNotFound_GuestGetsEmpty()
    {
        // Arrange
        var org = new Org(_host);
        var guest = org.Guest();
        GrantProject(org, guest, "OPS");

        // Act
        var unknown = await _host.Sites.ListForProjectItemsAsync(org.Admin, "NOPE", CancellationToken.None);
        var asGuest = (await _host.Sites.ListForProjectItemsAsync(guest, "OPS", CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(unknown.Failure?.Code, Is.EqualTo(WorkErrorCodes.ProjectNotFound));
            Assert.That(asGuest, Is.Empty);
        }
    }
}
