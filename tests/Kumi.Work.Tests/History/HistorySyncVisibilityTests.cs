using Kumi.Abstractions;
using Kumi.Work.Tests.OwnItems;
using static Kumi.Work.Tests.History.HistorySupport;
using static Kumi.Work.Tests.History.HistorySyncSupport;

namespace Kumi.Work.Tests.History;

/// <summary>
/// 只看自己項目的管理者做同步：看不到的上層不透露項目編號（訊息與沒匯入過同一句、回報裡那一邊是 null）。
/// 另外 JSON 陣列裡的 null 一筆是請求本身的問題，回 history.invalid 與那一筆的路徑。
/// </summary>
[TestFixture]
public sealed class HistorySyncVisibilityTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    /// <summary>需求 r-1（別人的、看不到）、需求 r-2 與任務 t-1（管理者自己建立的）；t-1 現在掛在 r-1 底下。</summary>
    private async Task<(Scenario Scenario, Actor Manager, Actor Other)> OwnOnlyWorldAsync()
    {
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB", Scenario.AgencyProject);
        await OwnItemsWorld.PublishAsync(_host, scenario, "WEB", blueprint => blueprint with
        {
            Roles = [.. blueprint.Roles, OwnItemsWorld.Role("manager_own", WorkPermissions.ProjectManage, WorkPermissions.ItemReadOwn)],
        });
        var manager = await scenario.MemberAsync("WEB", "manager_own");
        var other = await scenario.MemberAsync("WEB", "project_manager");
        var rows = new[]
        {
            Row("r-1", other.PersonId, "別人的需求").OfType("requirement"),
            Row("r-2", manager.PersonId, "我的需求").OfType("requirement"),
            Row("t-1", manager.PersonId, "我的任務", parent: "r-1").OfType("task"),
        };
        var imported = await _host.History.ImportItemsAsync(scenario.Admin, "WEB", Batch(rows), CancellationToken.None);
        Assert.That(imported.Succeeded, Is.True, () => imported.Failure!.Message);
        return (scenario, manager, other);
    }

    [Test]
    public async Task UpdateItemsAsync_ParentTheCallerCannotSee_IsFailedWithTheSameMessageAsNotImportedAndNoKey()
    {
        // Arrange
        var (_, manager, _) = await OwnOnlyWorldAsync();

        // Act
        var hidden = await _host.HistorySync.UpdateItemsAsync(
            manager, "WEB", Updates(Update("t-1", manager.PersonId) with { ParentExternalId = "r-1" }), CancellationToken.None);
        var missing = await _host.HistorySync.UpdateItemsAsync(
            manager, "WEB", Updates(Update("t-1", manager.PersonId) with { ParentExternalId = "never-imported" }), CancellationToken.None);

        // Assert
        var hiddenProblem = hidden.Value.Failed.Single().Problems.Single();
        var missingProblem = missing.Value.Failed.Single().Problems.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That((hiddenProblem.Path, hiddenProblem.Code), Is.EqualTo((missingProblem.Path, missingProblem.Code)));
            Assert.That(hiddenProblem.Message.Replace("r-1", "?"), Is.EqualTo(missingProblem.Message.Replace("never-imported", "?")));
            Assert.That(hiddenProblem.Message, Does.Not.Contain("WEB-"));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_MovingFromAParentTheCallerCannotSee_ReportsThatSideAsNull()
    {
        // Arrange
        var (_, manager, _) = await OwnOnlyWorldAsync();

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            manager, "WEB", Updates(Update("t-1", manager.PersonId) with { ParentExternalId = "r-2" }), CancellationToken.None);

        // Assert
        var change = result.Value.Changed.Single().Changes.Single(c => c.Field == "parent");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(change.Before, Is.Null, "舊的上層看不到，不能回項目編號");
            Assert.That(change.After?.GetString(), Is.EqualTo("WEB-2"));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_CallerSeesEverything_ReportsBothParentKeys()
    {
        // Arrange
        var (scenario, manager, _) = await OwnOnlyWorldAsync();

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            scenario.Admin, "WEB", Updates(Update("t-1", manager.PersonId) with { ParentExternalId = "r-2" }), CancellationToken.None);

        // Assert
        var change = result.Value.Changed.Single().Changes.Single(c => c.Field == "parent");
        Assert.That((change.Before?.GetString(), change.After?.GetString()), Is.EqualTo(("WEB-1", "WEB-2")));
    }

    [Test]
    public async Task Sync_NullRowInTheArray_IsAHistoryInvalidRequestWithThePathOfThatRow()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var updates = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", new() { Source = Source, Updates = [null!] }, CancellationToken.None);
        var itemDeletions = await _host.HistorySync.DeleteItemsAsync(world.Caller, "WEB", new() { Source = Source, Deletions = [Deletion("m-1", world.Member.PersonId), null!] }, CancellationToken.None);
        var edits = await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", new() { Source = Source, Edits = [null!] }, CancellationToken.None);
        var commentDeletions = await _host.HistorySync.DeleteCommentsAsync(world.Caller, "WEB", new() { Source = Source, Deletions = [null!] }, CancellationToken.None);
        var items = await _host.History.ImportItemsAsync(world.Caller, "WEB", new() { Source = Source, Rows = [null!] }, CancellationToken.None);
        var comments = await _host.History.ImportCommentsAsync(world.Caller, "WEB", new() { Source = Source, Comments = [null!] }, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(updates.Failure!.Code, Is.EqualTo(WorkErrorCodes.HistoryInvalid));
            Assert.That(ProblemPaths(updates.Failure.Details), Is.EqualTo(new[] { "updates/0" }));
            Assert.That(ProblemPaths(itemDeletions.Failure!.Details), Is.EqualTo(new[] { "deletions/1" }));
            Assert.That(ProblemPaths(edits.Failure!.Details), Is.EqualTo(new[] { "edits/0" }));
            Assert.That(ProblemPaths(commentDeletions.Failure!.Details), Is.EqualTo(new[] { "deletions/0" }));
            Assert.That((items.Failure!.Code, ProblemPaths(items.Failure.Details)), Is.EqualTo((WorkErrorCodes.HistoryInvalid, new[] { "rows/0" })));
            Assert.That((comments.Failure!.Code, ProblemPaths(comments.Failure.Details)), Is.EqualTo((WorkErrorCodes.HistoryInvalid, new[] { "comments/0" })));
        }
    }
}
