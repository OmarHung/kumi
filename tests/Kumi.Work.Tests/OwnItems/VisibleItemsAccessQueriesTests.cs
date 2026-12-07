using Kumi.Abstractions;
using Kumi.Blueprint.Model;

namespace Kumi.Work.Tests.OwnItems;

/// <summary>網站頁用的 <c>FindVisibleItemsAsync</c>：範圍和 ItemScope 一樣，另外帶清單要的欄位。</summary>
[TestFixture]
public sealed class VisibleItemsAccessQueriesTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task FindVisibleItemsAsync_ReaderOfEverything_GetsTheFieldsTheListNeeds()
    {
        // Arrange
        var world = await OwnItemsWorld.CreateAsync(_host);
        var ids = await IdsAsync(world);

        // Act
        var found = await _host.Access.FindVisibleItemsAsync(world.Editor, [ids.Assigned, ids.Created, ids.Others], CancellationToken.None);

        // Assert
        var assigned = found[ids.Assigned];
        using (Assert.EnterMultipleScope())
        {
            Assert.That(found.Keys, Is.EquivalentTo(new[] { ids.Assigned, ids.Created, ids.Others }));
            Assert.That(assigned.ItemKey, Is.EqualTo(world.Assigned.Key));
            Assert.That(assigned.ProjectKey, Is.EqualTo("WEB"));
            Assert.That(assigned.Title, Is.EqualTo("指派給執行者"));
            Assert.That(assigned.State, Is.EqualTo(world.Assigned.State));
            Assert.That(assigned.StateName, Is.EqualTo("待辦"));
            Assert.That(assigned.StateCategory, Is.EqualTo(StateCategory.NotStarted));
            Assert.That(assigned.AssigneeId, Is.EqualTo(world.Contributor.PersonId));
            Assert.That(assigned.UpdatedAt, Is.EqualTo(world.Assigned.UpdatedAt));
        }
    }

    [Test]
    public async Task FindVisibleItemsAsync_OwnOnlyMember_SeesOnlyTheirOwnItems()
    {
        // Arrange
        var world = await OwnItemsWorld.CreateAsync(_host);
        var ids = await IdsAsync(world);

        // Act
        var found = await _host.Access.FindVisibleItemsAsync(world.Contributor, [ids.Assigned, ids.Created, ids.Others], CancellationToken.None);

        // Assert
        Assert.That(found.Keys, Is.EquivalentTo(new[] { ids.Assigned, ids.Created }));
    }

    [Test]
    public async Task FindVisibleItemsAsync_DeletedItemOrUnknownId_IsLeftOut()
    {
        // Arrange
        var world = await OwnItemsWorld.CreateAsync(_host);
        var ids = await IdsAsync(world);
        await _host.Items.DeleteAsync(world.Scenario.Admin, world.Others.Key, CancellationToken.None);

        // Act
        var found = await _host.Access.FindVisibleItemsAsync(
            world.Scenario.Admin, [ids.Assigned, ids.Others, Guid.NewGuid()], CancellationToken.None);

        // Assert
        Assert.That(found.Keys, Is.EquivalentTo(new[] { ids.Assigned }));
    }

    [Test]
    public async Task FindVisibleItemsAsync_NonMemberAndOtherOrganization_SeeNothing()
    {
        // Arrange
        var world = await OwnItemsWorld.CreateAsync(_host);
        var ids = await IdsAsync(world);
        var otherOrganization = new Scenario(_host);

        // Act
        var stranger = await _host.Access.FindVisibleItemsAsync(world.Scenario.Person(), [ids.Assigned], CancellationToken.None);
        var otherAdmin = await _host.Access.FindVisibleItemsAsync(otherOrganization.Admin, [ids.Assigned], CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(stranger, Is.Empty);
            Assert.That(otherAdmin, Is.Empty);
        }
    }

    [Test]
    public async Task FindVisibleItemsAsync_StateMissingFromTheBlueprint_FallsBackToTheKey()
    {
        // Arrange
        var world = await OwnItemsWorld.CreateAsync(_host);
        var ids = await IdsAsync(world);
        await OwnItemsWorld.PublishAsync(_host, world.Scenario, "WEB", blueprint => blueprint with
        {
            Workflows =
            [
                .. blueprint.Workflows.Select(workflow => workflow with
                {
                    States = [.. workflow.States.Where(state => state.Key != world.Assigned.State)],
                }),
            ],
        });

        // Act
        var found = await _host.Access.FindVisibleItemsAsync(world.Editor, [ids.Assigned], CancellationToken.None);

        // Assert：藍圖沒有這個狀態時名稱用 key，類別照資料表存的。
        using (Assert.EnterMultipleScope())
        {
            Assert.That(found[ids.Assigned].StateName, Is.EqualTo(world.Assigned.State));
            Assert.That(found[ids.Assigned].StateCategory, Is.EqualTo(StateCategory.NotStarted));
        }
    }

    [Test]
    public async Task FindVisibleItemsAsync_EmptyInput_ReturnsEmpty()
    {
        // Arrange
        var world = await OwnItemsWorld.CreateAsync(_host);

        // Act
        var found = await _host.Access.FindVisibleItemsAsync(world.Editor, [], CancellationToken.None);

        // Assert
        Assert.That(found, Is.Empty);
    }

    private async Task<(Guid Assigned, Guid Created, Guid Others)> IdsAsync(OwnItemsWorld world)
    {
        var events = await EventFeed.OfAsync(_host, world.Scenario);
        Guid IdOf(WorkItem item) => events.First(e => e.Item.ItemKey == item.Key).Item.ItemId;
        return (IdOf(world.Assigned), IdOf(world.Created), IdOf(world.Others));
    }
}
