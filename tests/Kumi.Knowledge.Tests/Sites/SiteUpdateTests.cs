using Kumi.Abstractions;
using Kumi.Identity;

namespace Kumi.Knowledge.Tests.Sites;

/// <summary>修改網站：說明版本、衝突檢查、同名、封存、什麼都沒變，以及同時的修改。</summary>
[TestFixture]
public sealed class SiteUpdateTests
{
    private KnowledgeTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await KnowledgeTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private Task<Result<SiteDetail>> UpdateAsync(Actor actor, long number, SitePatch patch) =>
        _host.Sites.UpdateAsync(actor, number, patch, CancellationToken.None);

    [Test]
    public async Task UpdateAsync_ChangedDescription_BumpsRevisionAndStampsWhoAndWhen()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", description: "舊說明");
        var editor = org.Member();

        // Act
        var updated = (await UpdateAsync(editor, site.Site.Number, new SitePatch { Description = "新說明" })).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(updated.Description, Is.EqualTo("新說明"));
            Assert.That(updated.DescriptionRevision, Is.EqualTo(site.DescriptionRevision + 1));
            Assert.That(updated.DescriptionUpdatedAt, Is.GreaterThan(site.DescriptionUpdatedAt!.Value));
            Assert.That(updated.DescriptionUpdatedBy, Is.EqualTo(editor.PersonId));
            Assert.That(updated.Site.UpdatedAt, Is.GreaterThan(site.Site.UpdatedAt));
            Assert.That(updated.Site.UpdatedBy, Is.EqualTo(editor.PersonId));
        }
    }

    [Test]
    public async Task UpdateAsync_OnlyNameAndUrl_KeepsTheDescriptionRevision()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", "https://example.com", "說明");

        // Act
        var updated = (await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Name = "新官網", Url = "https://example.org" })).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(updated.Site.Name, Is.EqualTo("新官網"));
            Assert.That(updated.Site.Url, Is.EqualTo("https://example.org"));
            Assert.That(updated.Description, Is.EqualTo("說明"));
            Assert.That(updated.DescriptionRevision, Is.EqualTo(site.DescriptionRevision));
            Assert.That(updated.DescriptionUpdatedAt, Is.EqualTo(site.DescriptionUpdatedAt));
        }
    }

    [Test]
    public async Task UpdateAsync_SameDescription_DoesNotBumpTheRevisionOrTouchTheSite()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", "https://example.com", "說明");

        // Act
        var updated = (await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Description = "說明" })).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(updated.DescriptionRevision, Is.EqualTo(site.DescriptionRevision));
            Assert.That(updated.Site.UpdatedAt, Is.EqualTo(site.Site.UpdatedAt));
            Assert.That(updated.Site.UpdatedBy, Is.EqualTo(site.Site.UpdatedBy));
        }
    }

    [Test]
    public async Task UpdateAsync_NothingChanged_LeavesUpdatedAtAlone()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", "https://example.com", "說明");
        var other = org.Member();

        // Act
        var updated = (await UpdateAsync(other, site.Site.Number, new SitePatch { Name = "官網", Url = "https://example.com" })).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(updated.Site.UpdatedAt, Is.EqualTo(site.Site.UpdatedAt));
            Assert.That(updated.Site.UpdatedBy, Is.EqualTo(site.Site.UpdatedBy));
        }
    }

    [Test]
    public async Task UpdateAsync_StaleExpectedRevision_ConflictsAndChangesNothing()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", "https://example.com", "說明");
        (await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Description = "別人改的" })).Succeeded();

        // Act
        var result = await UpdateAsync(
            org.Admin,
            site.Site.Number,
            new SitePatch { Name = "順便改名", Url = "https://example.org", Description = "我的版本", ExpectedDescriptionRevision = site.DescriptionRevision });

        // Assert
        var current = (await _host.Sites.GetAsync(org.Admin, site.Site.Number, CancellationToken.None)).Succeeded();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteDescriptionConflict));
            Assert.That(current.Site.Name, Is.EqualTo("官網"));
            Assert.That(current.Site.Url, Is.EqualTo("https://example.com"));
            Assert.That(current.Description, Is.EqualTo("別人改的"));
        }
    }

    [Test]
    public async Task UpdateAsync_RenameToAnotherSitesNameIgnoringCase_IsNameTaken()
    {
        // Arrange
        var org = new Org(_host);
        await org.CreateAsync("Alpha");
        var beta = await org.CreateAsync("Beta");
        var archived = await org.CreateAsync("Gamma");
        (await _host.Sites.SetArchivedAsync(org.Admin, archived.Site.Number, true, CancellationToken.None)).Succeeded();

        // Act
        var toActive = await UpdateAsync(org.Admin, beta.Site.Number, new SitePatch { Name = "ALPHA" });
        var toArchived = await UpdateAsync(org.Admin, beta.Site.Number, new SitePatch { Name = "gamma" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(toActive.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
            Assert.That(toArchived.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
        }
    }

    [Test]
    public async Task UpdateAsync_ChangingOnlyTheCaseOfItsOwnName_Succeeds()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("my site");

        // Act
        var updated = await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Name = "My Site" });

        // Assert
        Assert.That(updated.Succeeded().Site.Name, Is.EqualTo("My Site"));
    }

    [Test]
    public async Task UpdateAsync_ArchivedSite_RefusesEveryChange()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", description: "說明");
        (await _host.Sites.SetArchivedAsync(org.Admin, site.Site.Number, true, CancellationToken.None)).Succeeded();

        // Act
        var byName = await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Name = "新名稱" });
        var byUrl = await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Url = "https://example.com" });
        var byDescription = await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Description = "新說明" });

        // Assert
        Assert.That(
            new[] { byName, byUrl, byDescription }.Select(r => r.Failure?.Code),
            Is.All.EqualTo(KnowledgeErrorCodes.SiteArchived));
    }

    [TestCase(null)]
    [TestCase("  \n\t ")]
    public async Task UpdateAsync_BlankDescription_ClearsItAndBumpsTheRevision(string? blank)
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", description: "說明");

        // Act
        var updated = (await UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Description = blank })).Succeeded();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(updated.Description, Is.Null);
            Assert.That(updated.DescriptionRevision, Is.EqualTo(site.DescriptionRevision + 1));
        }
    }

    [Test]
    public async Task UpdateAsync_GuestOrStranger_IsNotFound()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網");

        // Act
        var byGuest = await UpdateAsync(org.Guest(), site.Site.Number, new SitePatch { Name = "訪客改的" });
        var byStranger = await UpdateAsync(org.Stranger(), site.Site.Number, new SitePatch { Name = "外人改的" });

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(byGuest.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNotFound));
            Assert.That(byStranger.Failure?.Code, Is.EqualTo(KnowledgeErrorCodes.SiteNotFound));
        }
    }

    [Test]
    public async Task UpdateAsync_ConcurrentRenamesToTheSameName_OnlyOneWins()
    {
        // Arrange
        var org = new Org(_host);
        var sites = new List<SiteDetail>();
        foreach (var index in Enumerable.Range(0, 6))
        {
            sites.Add(await org.CreateAsync($"站 {index}"));
        }

        // Act
        var results = await Task.WhenAll(sites.Select(site =>
            UpdateAsync(org.Admin, site.Site.Number, new SitePatch { Name = "同一個名字" })));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(results.Count(r => r.Succeeded), Is.EqualTo(1));
            Assert.That(results.Where(r => !r.Succeeded).Select(r => r.Failure!.Code), Is.All.EqualTo(KnowledgeErrorCodes.SiteNameTaken));
        }
    }

    [Test]
    public async Task UpdateAsync_ConcurrentEditsWithTheSameExpectedRevision_OnlyOneWins()
    {
        // Arrange
        var org = new Org(_host);
        var site = await org.CreateAsync("官網", description: "說明");

        // Act
        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(index =>
            UpdateAsync(
                org.Admin,
                site.Site.Number,
                new SitePatch { Description = $"版本 {index}", ExpectedDescriptionRevision = site.DescriptionRevision })));

        // Assert
        var current = (await _host.Sites.GetAsync(org.Admin, site.Site.Number, CancellationToken.None)).Succeeded();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(results.Count(r => r.Succeeded), Is.EqualTo(1));
            Assert.That(results.Where(r => !r.Succeeded).Select(r => r.Failure!.Code), Is.All.EqualTo(KnowledgeErrorCodes.SiteDescriptionConflict));
            Assert.That(current.DescriptionRevision, Is.EqualTo(site.DescriptionRevision + 1));
        }
    }
}
