using Kumi.Abstractions;
using Kumi.Work.Tests.OwnItems;
using static Kumi.Work.Tests.History.HistorySupport;
using static Kumi.Work.Tests.History.HistorySyncSupport;

namespace Kumi.Work.Tests.History;

/// <summary>歷史同步刪項目：連同下層一起刪、刪除的人與時間照給的、已經刪除的不重做。</summary>
[TestFixture]
public sealed class HistorySyncItemDeleteTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task DeleteItemsAsync_ItemWithDescendants_DeletesThemAllWithTheGivenPersonAndTime()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);
        var at = Past(2).AddMilliseconds(250);

        // Act
        var result = await _host.HistorySync.DeleteItemsAsync(world.Caller, "WEB", Deletions(Deletion("t-1", world.Member.PersonId, at)), CancellationToken.None);
        var task = await DeletedItems.ReadAsync(_host, world.Scenario, "WEB-2");
        var subtask = await DeletedItems.ReadAsync(_host, world.Scenario, "WEB-3");
        var requirement = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
            Assert.That(result.Value.Deleted.Select(d => (d.ExternalId, d.ItemKey)), Is.EqualTo(new[] { ("t-1", "WEB-2") }), "連帶刪掉的下層不列");
            Assert.That((task.DeletedAt, task.DeletedBy), Is.EqualTo((at, world.Member.PersonId)));
            Assert.That((subtask.DeletedAt, subtask.DeletedBy), Is.EqualTo((at, world.Member.PersonId)));
            Assert.That(task.ActivityKinds, Does.Contain("deleted"));
            Assert.That(subtask.ActivityKinds, Does.Contain("deleted"));
            Assert.That(requirement.Key, Is.EqualTo("WEB-1"), "上層不受影響");
        }
    }

    [Test]
    public async Task DeleteItemsAsync_Descendants_EachWriteADeletedEventMarkedAsHistory()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);
        var before = (await EventFeed.OfAsync(_host, world.Scenario)).Count;

        // Act
        await _host.HistorySync.DeleteItemsAsync(world.Caller, "WEB", Deletions(Deletion("t-1", world.Member.PersonId)), CancellationToken.None);
        var events = (await EventFeed.OfAsync(_host, world.Scenario)).Skip(before).ToArray();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(events.Select(e => e.Kind), Is.EqualTo(new[] { WorkEventKind.ItemDeleted, WorkEventKind.ItemDeleted }));
            Assert.That(events.Select(e => e.Item.ItemKey), Is.EquivalentTo(new[] { "WEB-2", "WEB-3" }));
            Assert.That(events.All(e => e.Item.History && e.Item.Imported && e.ActorPersonId == world.Member.PersonId), Is.True);
        }
    }

    [Test]
    public async Task DeleteItemsAsync_AlreadyDeletedOrSentAgain_IsAlreadyDeletedAndWritesNothing()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);
        await _host.HistorySync.DeleteItemsAsync(world.Caller, "WEB", Deletions(Deletion("t-1", world.Member.PersonId)), CancellationToken.None);
        var before = (await EventFeed.OfAsync(_host, world.Scenario)).Count;
        var deletedAt = (await DeletedItems.ReadAsync(_host, world.Scenario, "WEB-2")).DeletedAt;

        // Act
        var again = await _host.HistorySync.DeleteItemsAsync(
            world.Caller, "WEB", Deletions(Deletion("t-1", world.Member.PersonId, Past(0)), Deletion("s-1", world.Member.PersonId, Past(0))), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(again.Value.Deleted, Is.Empty);
            Assert.That(again.Value.AlreadyDeleted.Select(d => (d.ExternalId, d.ItemKey)), Is.EqualTo(new[] { ("t-1", "WEB-2"), ("s-1", "WEB-3") }));
            Assert.That((await EventFeed.OfAsync(_host, world.Scenario)).Count, Is.EqualTo(before));
            Assert.That((await DeletedItems.ReadAsync(_host, world.Scenario, "WEB-2")).DeletedAt, Is.EqualTo(deletedAt));
        }
    }

    [Test]
    public async Task DeleteItemsAsync_ExternalIdsThatCannotBeDeleted_AreSkippedWithTheirReason()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await world.Scenario.CreateProjectAsync("OPS");
        var opsMember = await world.Scenario.MemberAsync("OPS", "editor");
        await _host.History.ImportItemsAsync(world.Scenario.Admin, "OPS", Batch(Row("o-1", opsMember.PersonId)), CancellationToken.None);

        // Act
        var result = await _host.HistorySync.DeleteItemsAsync(
            world.Caller, "WEB", Deletions(Deletion("never", world.Member.PersonId), Deletion("o-1", world.Member.PersonId)), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Skipped.Select(s => (s.ExternalId, s.Reason)), Is.EqualTo(new[] { ("never", HistorySkipReasons.NotImported), ("o-1", HistorySkipReasons.OtherProject) }));
            Assert.That((await _host.Items.GetAsync(world.Scenario.Admin, "OPS-1", CancellationToken.None)).Succeeded, Is.True);
        }
    }

    [Test]
    public async Task DeleteItemsAsync_DeleterWhoIsNotAMember_IsFailedAndNothingIsDeleted()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var result = await _host.HistorySync.DeleteItemsAsync(
            world.Caller, "WEB", Deletions(Deletion("m-1", world.Scenario.Person().PersonId)), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Failed.Select(f => (f.ExternalId, ProblemPaths(f.Problems).Single())), Is.EqualTo(new[] { ("m-1", "deletions/0/deleted_by") }));
            Assert.That((await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Succeeded, Is.True);
        }
    }

    [Test]
    public async Task DeleteItemsAsync_DescendantTheCallerCannotSee_IsFailedAndNothingIsDeleted()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB", Scenario.AgencyProject);
        await OwnItemsWorld.PublishAsync(_host, scenario, "WEB", blueprint => blueprint with
        {
            Roles = [.. blueprint.Roles, OwnItemsWorld.Role("manager_own", WorkPermissions.ProjectManage, WorkPermissions.ItemReadOwn)],
        });
        var manager = await scenario.MemberAsync("WEB", "manager_own");
        var other = await scenario.MemberAsync("WEB", "project_manager");
        await _host.History.ImportItemsAsync(
            scenario.Admin,
            "WEB",
            Batch(Row("r-1", manager.PersonId, "我的需求").OfType("requirement"), Row("t-1", other.PersonId, "別人的任務", parent: "r-1").OfType("task")),
            CancellationToken.None);

        // Act
        var result = await _host.HistorySync.DeleteItemsAsync(manager, "WEB", Deletions(Deletion("r-1", other.PersonId)), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Failed.Select(f => f.ExternalId), Is.EqualTo(new[] { "r-1" }));
            Assert.That((await _host.Items.GetAsync(scenario.Admin, "WEB-1", CancellationToken.None)).Succeeded, Is.True);
            Assert.That((await _host.Items.GetAsync(scenario.Admin, "WEB-2", CancellationToken.None)).Succeeded, Is.True);
        }
    }

    [Test]
    public async Task DeleteItemsAsync_RequestRules_AreTheSameAsTheOtherSyncEndpoints()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var archivedWorld = await WorldAsync(_host, "OLD");
        await _host.Projects.ArchiveAsync(archivedWorld.Scenario.Admin, "OLD", CancellationToken.None);

        // Act
        var forbidden = await _host.HistorySync.DeleteItemsAsync(world.Member, "WEB", Deletions(Deletion("m-1", world.Member.PersonId)), CancellationToken.None);
        var archived = await _host.HistorySync.DeleteItemsAsync(archivedWorld.Caller, "OLD", Deletions(Deletion("m-1", world.Member.PersonId)), CancellationToken.None);
        var empty = await _host.HistorySync.DeleteItemsAsync(world.Caller, "WEB", Deletions(), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(forbidden.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
            Assert.That(archived.Failure?.Code, Is.EqualTo(WorkErrorCodes.ProjectArchived));
            Assert.That((empty.Failure?.Code, Paths(empty.Failure).Single()), Is.EqualTo((WorkErrorCodes.HistoryInvalid, "deletions")));
        }
    }
}
