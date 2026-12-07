using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;
using Kumi.Ai.Actions;
using Kumi.Ai.Actions.SavedViews;
using Kumi.Work;

namespace Kumi.Ai.Tests.Actions.SavedViews;

/// <summary>AI 建議建立、修改檢視時的網站條件：專案與「我的工作」的檢視都收，格式不對建立時就擋。</summary>
[TestFixture]
public sealed class SavedViewSiteConditionTests
{
    private static readonly Actor Member = new(Guid.NewGuid(), Guid.NewGuid(), IsOrganizationAdmin: false);

    private RecordingSavedViews _views = null!;
    private SavedViewActionHandler _handler = null!;

    [SetUp]
    public void CreateHandler()
    {
        _views = new RecordingSavedViews();
        _handler = new SavedViewActionHandler(new ServiceCollection().AddSingleton<ISavedViewService>(_views).BuildServiceProvider());
    }

    private Task<Result<PreparedAction>> PrepareAsync(string? projectKey, object change) =>
        _handler.PrepareAsync(
            new ActionContext(Member, projectKey, null), JsonSerializer.SerializeToElement(new { changes = new[] { change } }), CancellationToken.None);

    [TestCase("WEB")]
    [TestCase(null)]
    public async Task Create_WithSite_ShowsItOnTheCardAndPassesItToTheService(string? projectKey)
    {
        // Arrange
        var change = new { action = "create", name = "官網的", site = 12 };

        // Act
        var prepared = await PrepareAsync(projectKey, change);
        var applied = await _handler.ApplyStepAsync(
            new ActionContext(Member, projectKey, null), prepared.Value.State, 0, new Dictionary<string, string>(), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(prepared.Failure, Is.Null);
            Assert.That(prepared.Value.Steps.Single().After, Does.Contain("網站：#12"));
            Assert.That(applied.Failure, Is.Null);
            Assert.That(_views.Drafts.Single().Query.Site, Is.EqualTo(12L));
        }
    }

    [Test]
    public async Task Update_NullSite_ClearsItAndOtherwiseKeepsTheRestOfTheView()
    {
        // Arrange
        var existing = RecordingSavedViews.View("官網的", query: new SavedViewQuery("task", null, "me", null, null, null, null, Site: 12));
        _views.Project.Add(existing);

        // Act
        var prepared = await PrepareAsync("WEB", new { action = "update", viewId = existing.Id, site = (long?)null });
        await _handler.ApplyStepAsync(
            new ActionContext(Member, "WEB", null), prepared.Value.State, 0, new Dictionary<string, string>(), CancellationToken.None);

        // Assert
        var query = _views.Drafts.Single().Query;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(query.Site, Is.Null);
            Assert.That((query.Type, query.Assignee), Is.EqualTo(("task", "me")));
        }
    }

    [Test]
    public async Task Update_WithoutSite_KeepsTheStoredSite()
    {
        // Arrange
        var existing = RecordingSavedViews.View("官網的", query: new SavedViewQuery(null, null, null, null, null, null, null, Site: 12));
        _views.Project.Add(existing);

        // Act
        var prepared = await PrepareAsync("WEB", new { action = "update", viewId = existing.Id, name = "新名字" });
        await _handler.ApplyStepAsync(
            new ActionContext(Member, "WEB", null), prepared.Value.State, 0, new Dictionary<string, string>(), CancellationToken.None);

        // Assert
        Assert.That(_views.Drafts.Single().Query.Site, Is.EqualTo(12L));
    }

    [TestCase("12")]
    [TestCase("0")]
    [TestCase("-4")]
    [TestCase("1.5")]
    public async Task Create_SiteNotAPositiveInteger_IsRejectedAtThePath(string raw)
    {
        // Arrange
        var change = JsonSerializer.Deserialize<JsonElement>($$"""{"action":"create","name":"壞的","site":{{(raw == "12" ? "\"12\"" : raw)}}}""");

        // Act
        var result = await PrepareAsync("WEB", change);

        // Assert
        Assert.That(result.Failure?.Details.Select(d => d.Path), Is.EqualTo(new[] { "changes[0].site" }));
    }
}
