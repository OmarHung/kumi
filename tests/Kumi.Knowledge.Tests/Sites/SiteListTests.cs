using Kumi.Identity;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>清單：排序、封存、搜尋（含跳脫）、limit 與條件檢查。</summary>
[TestFixture]
public sealed class SiteListTests
{
    private KnowledgeTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await KnowledgeTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private async Task<string[]> NamesAsync(Org org, SiteQuery query, Abstractions.Actor? actor = null) =>
        [.. (await _host.Sites.ListAsync(actor ?? org.Admin, query, CancellationToken.None)).Succeeded().Select(e => e.Site.Name)];

    [Test]
    public async Task ListAsync_SortsByNameIgnoringCase_AndArchivedLastOnlyWhenAsked()
    {
        // Arrange
        var org = new Org(_host);
        await org.CreateAsync("banana");
        await org.CreateAsync("Apple");
        var old = await org.CreateAsync("aaa 舊站");
        await _host.Sites.SetArchivedAsync(org.Admin, old.Site.Number, true, CancellationToken.None);

        // Act
        var visible = await NamesAsync(org, new SiteQuery());
        var withArchived = await NamesAsync(org, new SiteQuery(IncludeArchived: true));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(visible, Is.EqualTo(new[] { "Apple", "banana" }));
            Assert.That(withArchived, Is.EqualTo(new[] { "Apple", "banana", "aaa 舊站" }));
        }
    }

    [Test]
    public async Task ListAsync_SearchMatchesNameUrlAndDescriptionIgnoringCase()
    {
        // Arrange
        var org = new Org(_host);
        await org.CreateAsync("官網");
        await org.CreateAsync("商店", url: "https://Shop.EXAMPLE.com");
        await org.CreateAsync("後台", description: "部署在 Staging 主機");

        // Act
        var byName = await NamesAsync(org, new SiteQuery("官"));
        var byUrl = await NamesAsync(org, new SiteQuery("shop.example"));
        var byDescription = await NamesAsync(org, new SiteQuery("  STAGING "));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(byName, Is.EqualTo(new[] { "官網" }));
            Assert.That(byUrl, Is.EqualTo(new[] { "商店" }));
            Assert.That(byDescription, Is.EqualTo(new[] { "後台" }));
        }
    }

    [Test]
    public async Task ListAsync_SnippetOnlyWhenTheDescriptionAloneMatched()
    {
        // Arrange
        var org = new Org(_host);
        await org.CreateAsync("後台", description: "## 主機\n- 備援在 db01 上");
        await org.CreateAsync("db01 儀表板", description: "- db01 的監控");
        await org.CreateAsync("商店", url: "https://db01.example.com", description: "- db01");

        // Act
        var hits = (await _host.Sites.ListAsync(org.Admin, new SiteQuery("db01"), CancellationToken.None)).Succeeded();
        var all = (await _host.Sites.ListAsync(org.Admin, new SiteQuery(), CancellationToken.None)).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(hits.Single(e => e.Site.Name == "後台").Snippet, Is.EqualTo("備援在 db01 上"));
            Assert.That(hits.Single(e => e.Site.Name == "db01 儀表板").Snippet, Is.Null);
            Assert.That(hits.Single(e => e.Site.Name == "商店").Snippet, Is.Null);
            Assert.That(all.Select(e => e.Snippet), Is.All.Null, "沒有搜尋文字就沒有摘錄");
        }
    }

    [Test]
    public async Task ListAsync_SearchEscapesLikeWildcards()
    {
        // Arrange
        var org = new Org(_host);
        await org.CreateAsync("甲 100% 站");
        await org.CreateAsync("乙 a_b 站");
        await org.CreateAsync("丙 axb 站");
        await org.CreateAsync(@"丁 c\d 站");

        // Act
        var percent = await NamesAsync(org, new SiteQuery("%"));
        var underscore = await NamesAsync(org, new SiteQuery("a_b"));
        var backslash = await NamesAsync(org, new SiteQuery(@"c\d"));
        var onlyWildcard = await NamesAsync(org, new SiteQuery("_"));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(percent, Is.EqualTo(new[] { "甲 100% 站" }));
            Assert.That(underscore, Is.EqualTo(new[] { "乙 a_b 站" }));
            Assert.That(backslash, Is.EqualTo(new[] { @"丁 c\d 站" }));
            Assert.That(onlyWildcard, Is.EqualTo(new[] { "乙 a_b 站" }));
        }
    }

    [Test]
    public async Task ListAsync_LimitCapsTheResult()
    {
        // Arrange
        var org = new Org(_host);
        foreach (var name in new[] { "a", "b", "c" })
        {
            await org.CreateAsync(name);
        }

        // Act
        var names = await NamesAsync(org, new SiteQuery(Limit: 2));

        // Assert
        Assert.That(names, Is.EqualTo(new[] { "a", "b" }));
    }

    [Test]
    public async Task ListAsync_InvalidConditions_AreRejectedWithTheParameterPath()
    {
        // Arrange
        var org = new Org(_host);

        // Act
        var tooLong = await _host.Sites.ListAsync(org.Admin, new SiteQuery(new string('x', SiteRules.MaxSearchLength + 1)), CancellationToken.None);
        var control = await _host.Sites.ListAsync(org.Admin, new SiteQuery("a\u0001"), CancellationToken.None);
        var zero = await _host.Sites.ListAsync(org.Admin, new SiteQuery(Limit: 0), CancellationToken.None);
        var huge = await _host.Sites.ListAsync(org.Admin, new SiteQuery(Limit: SiteRules.MaxListLimit + 1), CancellationToken.None);
        var guest = await _host.Sites.ListAsync(org.Guest(), new SiteQuery(Limit: 0), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(tooLong.Failure?.Details.Single().Path, Is.EqualTo("q"));
            Assert.That(control.Failure?.Details.Single().Path, Is.EqualTo("q"));
            Assert.That(zero.Failure?.Details.Single().Path, Is.EqualTo("limit"));
            Assert.That(huge.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.QueryInvalid));
            Assert.That(guest.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.QueryInvalid));
        }
    }

    [Test]
    public async Task ListAsync_OtherOrganizationsSites_AreNotListed()
    {
        // Arrange
        var org = new Org(_host);
        var other = new Org(_host);
        await other.CreateAsync("別人的");

        // Act
        var names = await NamesAsync(org, new SiteQuery());

        // Assert
        Assert.That(names, Is.Empty);
    }

    [Test]
    public async Task ListAsync_ProjectsAreFilteredByWhatTheCallerCanSee()
    {
        // Arrange
        var org = new Org(_host);
        var manager = org.Member();
        var site = await org.CreateAsync("官網");
        var visible = Guid.NewGuid();
        var hidden = Guid.NewGuid();
        _host.Work.Grant(org.Id, org.Admin.PersonId, visible, "VIS", FakeWorkAccessQueries.ManagerPermissions);
        _host.Work.Grant(org.Id, org.Admin.PersonId, hidden, "HID", FakeWorkAccessQueries.ManagerPermissions);
        await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "HID", CancellationToken.None);
        await _host.Sites.LinkProjectAsync(org.Admin, site.Site.Number, "VIS", CancellationToken.None);
        _host.Work.Grant(org.Id, manager.PersonId, visible, "VIS", FakeWorkAccessQueries.ViewerPermissions);

        // Act
        var admin = (await _host.Sites.ListAsync(org.Admin, new SiteQuery(), CancellationToken.None)).Succeeded().Single();
        var member = (await _host.Sites.ListAsync(manager, new SiteQuery(), CancellationToken.None)).Succeeded().Single();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(admin.Projects.Select(p => p.Key), Is.EqualTo(new[] { "HID", "VIS" }));
            Assert.That(member.Projects.Select(p => p.Key), Is.EqualTo(new[] { "VIS" }));
        }
    }
}
