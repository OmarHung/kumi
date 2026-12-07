using Kumi.Abstractions;

namespace Kumi.Work.Tests.Items;

/// <summary>依網站篩選用的項目編號條件（<see cref="WorkItemQuery.ItemIds"/>）：專案的清單與跨專案的清單同一套。</summary>
[TestFixture]
public sealed class ItemIdsFilterTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private async Task<Guid> IdOfAsync(Actor actor, string key)
    {
        var found = await _host.Access.ResolveItemAsync(actor, key, CancellationToken.None);
        return found.Value.ItemId;
    }

    private async Task<(Scenario Scenario, string[] Keys, Guid[] Ids)> ArrangeAsync()
    {
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB");
        await scenario.CreateProjectAsync("APP");
        var a = await scenario.CreateTaskAsync("WEB", "甲");
        var b = await scenario.CreateTaskAsync("WEB", "乙");
        var c = await scenario.CreateTaskAsync("APP", "丙");
        string[] keys = [a.Key, b.Key, c.Key];
        var ids = new List<Guid>();
        foreach (var key in keys)
        {
            ids.Add(await IdOfAsync(scenario.Admin, key));
        }

        return (scenario, keys, [.. ids]);
    }

    [Test]
    public async Task ListAsync_ItemIds_KeepsOnlyThoseItemsOfTheProject()
    {
        // Arrange
        var (scenario, keys, ids) = await ArrangeAsync();

        // Act：丙在別的專案，編號對不上也不算錯。
        var page = await _host.Items.ListAsync(
            scenario.Admin, "WEB", new WorkItemQuery { ItemIds = [ids[1], ids[2]] }, CancellationToken.None);

        // Assert
        Assert.That(page.Value.Items.Select(i => i.Key), Is.EqualTo(new[] { keys[1] }));
    }

    [Test]
    public async Task ListAsync_EmptyItemIds_MatchesNothing_AndNullIsNoLimit()
    {
        // Arrange
        var (scenario, _, _) = await ArrangeAsync();

        // Act
        var none = await _host.Items.ListAsync(scenario.Admin, "WEB", new WorkItemQuery { ItemIds = [] }, CancellationToken.None);
        var all = await _host.Items.ListAsync(scenario.Admin, "WEB", new WorkItemQuery(), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(none.Value.Items, Is.Empty);
            Assert.That(all.Value.Items, Has.Count.EqualTo(2));
        }
    }

    [Test]
    public async Task ListAsync_ItemIds_IntersectsWithOtherConditions()
    {
        // Arrange
        var (scenario, keys, ids) = await ArrangeAsync();
        await _host.Items.TransitionAsync(scenario.Admin, keys[0], "done", CancellationToken.None);

        // Act
        var page = await _host.Items.ListAsync(
            scenario.Admin,
            "WEB",
            new WorkItemQuery { ItemIds = [ids[0], ids[1]], StateCategories = [Kumi.Blueprint.Model.StateCategory.NotStarted] },
            CancellationToken.None);

        // Assert
        Assert.That(page.Value.Items.Select(i => i.Key), Is.EqualTo(new[] { keys[1] }));
    }

    [Test]
    public async Task ListAcrossProjectsAsync_ItemIds_KeepsOnlyThoseItems_AndEmptyMatchesNothing()
    {
        // Arrange
        var (scenario, keys, ids) = await ArrangeAsync();

        // Act
        var some = await _host.Items.ListAcrossProjectsAsync(
            scenario.Admin, CrossProjectScope.All, new WorkItemQuery { ItemIds = [ids[0], ids[2]] }, CancellationToken.None);
        var none = await _host.Items.ListAcrossProjectsAsync(
            scenario.Admin, CrossProjectScope.All, new WorkItemQuery { ItemIds = [] }, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(some.Value.Items.Select(i => i.Key), Is.EquivalentTo(new[] { keys[0], keys[2] }));
            Assert.That(none.Value.Items, Is.Empty);
        }
    }
}
