using Kumi.Abstractions;
using static Kumi.Work.Tests.SavedViews.SavedViewCrudTests;

namespace Kumi.Work.Tests.SavedViews;

/// <summary>檢視的網站條件：存正整數的網站編號（不檢查網站存不存在），不是正整數的擋下。</summary>
[TestFixture]
public sealed class SavedViewSiteConditionTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task CreateAsync_Site_IsStoredAndListedBackWithoutCheckingTheSiteExists()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB");
        var query = Empty with { Site = 4242 };

        // Act
        var created = await Create(scenario.Admin, "官網的", query);
        var listed = await _host.SavedViews.ListAsync(scenario.Admin, "WEB", CancellationToken.None);

        // Assert
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
        Assert.That(listed.Value.Single().Query.Site, Is.EqualTo(4242));
    }

    [TestCase(0L)]
    [TestCase(-1L)]
    public async Task CreateAsync_SiteNotPositive_IsInvalidWithThePath(long site)
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB");

        // Act
        var result = await Create(scenario.Admin, "壞的", Empty with { Site = site });

        // Assert
        Assert.That(result.Failure!.Details.Select(d => d.Path), Is.EqualTo(new[] { "query.site" }));
    }

    [Test]
    public async Task ReplaceAsync_CanChangeAndClearTheSite()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB");
        var view = (await Create(scenario.Admin, "官網的", Empty with { Site = 3 })).Value;

        // Act
        var changed = await _host.SavedViews.ReplaceAsync(
            scenario.Admin, "WEB", view.Id, new SavedViewDraft("官網的", SavedViewLayout.Table, Empty with { Site = 5 }), CancellationToken.None);
        var cleared = await _host.SavedViews.ReplaceAsync(
            scenario.Admin, "WEB", view.Id, new SavedViewDraft("官網的", SavedViewLayout.Table, Empty), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(changed.Value.Query.Site, Is.EqualTo(5));
            Assert.That(cleared.Value.Query.Site, Is.Null);
        }
    }

    private Task<Result<SavedView>> Create(Actor actor, string name, SavedViewQuery query) =>
        _host.SavedViews.CreateAsync(actor, "WEB", new SavedViewDraft(name, SavedViewLayout.Table, query), CancellationToken.None);
}
