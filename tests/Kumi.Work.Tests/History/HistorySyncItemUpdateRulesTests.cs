using Kumi.Abstractions;
using Kumi.Work.Tests.OwnItems;
using static Kumi.Work.Tests.History.HistorySupport;
using static Kumi.Work.Tests.History.HistorySyncSupport;

namespace Kumi.Work.Tests.History;

/// <summary>歷史同步改項目的規則：狀態直接設定、每一筆各自失敗、略過的原因、權限與範圍。</summary>
[TestFixture]
public sealed class HistorySyncItemUpdateRulesTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task UpdateItemsAsync_State_IsSetDirectlyEvenWhenNoTransitionAllowsIt()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("r-1", world.Member.PersonId) with { State = "closed" }), CancellationToken.None);
        var item = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;
        var activities = await ActivityLog.AllAsync(_host, world.Caller, "WEB-1");
        var last = await EventFeed.LastAsync(_host, world.Scenario);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Changed[0].Changes.Select(c => (c.Field, ActivityLog.Text(c.Before), ActivityLog.Text(c.After))), Is.EqualTo(new (string, string?, string?)[] { ("state", "\"confirming\"", "\"closed\"") }));
            Assert.That((item.State, item.StateCategory), Is.EqualTo(("closed", Kumi.Blueprint.Model.StateCategory.Done)));
            var transition = activities.Single(a => a.Kind == ActivityKind.Transitioned);
            Assert.That((transition.FromState, transition.ToState, transition.ActorId, transition.At, transition.ImportedFrom), Is.EqualTo(("confirming", "closed", world.Member.PersonId, SyncTime, "monday")));
            Assert.That((last.Kind, last.Item.History, last.Item.Imported), Is.EqualTo((WorkEventKind.ItemTransitioned, true, true)));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_FieldsAndState_LeaveBothAnUpdatedAndATransitionedActivity()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId) with { Title = "新標題", State = "doing" }), CancellationToken.None);
        var kinds = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Select(a => a.Kind).Where(k => k != ActivityKind.Commented);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Changed[0].Changes.Select(c => c.Field), Is.EqualTo(new[] { "title", "state" }));
            Assert.That(kinds, Is.EqualTo(new[] { ActivityKind.Created, ActivityKind.Updated, ActivityKind.Transitioned }));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_StateNotInTheWorkflow_IsFailedAndNothingChanges()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId) with { Title = "不該寫進去", State = "nope" }), CancellationToken.None);
        var item = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Changed, Is.Empty);
            Assert.That(result.Value.Failed.Single().ExternalId, Is.EqualTo("m-1"));
            Assert.That(result.Value.Failed.Single().Problems.Select(p => (p.Code, p.Path)), Is.EqualTo(new[] { (WorkErrorCodes.ImportInvalid, "updates/0/state") }));
            Assert.That(item.Title, Is.EqualTo("舊項目"));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_StateOrTitleGivenAsNull_IsFailed()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var update = Update("m-1", world.Member.PersonId) with { Title = new Optional<string>(null!), State = new Optional<string>(null!) };

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(update), CancellationToken.None);

        // Assert
        Assert.That(ProblemPaths(result.Value.Failed.Single().Problems), Is.EquivalentTo(new[] { "updates/0/title", "updates/0/state" }));
    }

    [Test]
    public async Task UpdateItemsAsync_RowWithSeveralProblems_ReportsThemAllWithTheRowPaths()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var stranger = world.Scenario.Person();
        var update = Update("m-1", stranger.PersonId) with
        {
            Title = new string('字', 301),
            AssigneeId = stranger.PersonId,
            StartDate = new DateOnly(2026, 12, 20),
            DueDate = new DateOnly(2026, 12, 1),
            Fields = Scenario.Fields(("category", "nope"), ("unknown", 1)),
        };

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(update), CancellationToken.None);

        // Assert
        Assert.That(
            ProblemPaths(result.Value.Failed.Single().Problems),
            Is.EquivalentTo(new[]
            {
                "updates/0/changed_by", "updates/0/title", "updates/0/assignee", "updates/0/due_date", "updates/0/fields.category", "updates/0/fields.unknown",
            }));
    }

    [Test]
    public async Task UpdateItemsAsync_OneRowFails_TheOthersAreStillApplied()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await _host.History.ImportItemsAsync(world.Caller, "WEB", Batch(Row("m-2", world.Member.PersonId, "第二個")), CancellationToken.None);
        var batch = Updates(
            Update("m-1", world.Member.PersonId) with { Title = "改好了" },
            Update("m-2", world.Scenario.Person().PersonId) with { Title = "署名的人不是成員" },
            Update("m-1", world.Member.PersonId, Past(0)) with { Priority = Priority.Urgent });

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", batch, CancellationToken.None);
        var first = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;
        var second = (await _host.Items.GetAsync(world.Caller, "WEB-2", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Changed.Select(c => c.ExternalId), Is.EqualTo(new[] { "m-1", "m-1" }));
            Assert.That(result.Value.Failed.Select(f => (f.ExternalId, ProblemPaths(f.Problems).Single())), Is.EqualTo(new[] { ("m-2", "updates/1/changed_by") }));
            Assert.That((first.Title, first.Priority, second.Title), Is.EqualTo(("改好了", Priority.Urgent, "第二個")));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_ExternalIdsThatCannotBeApplied_AreSkippedWithTheirReason()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await world.Scenario.CreateProjectAsync("OPS");
        var opsMember = await world.Scenario.MemberAsync("OPS", "editor");
        await _host.History.ImportItemsAsync(world.Scenario.Admin, "OPS", Batch(Row("o-1", opsMember.PersonId)), CancellationToken.None);
        await _host.History.ImportItemsAsync(world.Caller, "WEB", Batch(Row("m-2", world.Member.PersonId)), CancellationToken.None);
        await _host.Items.DeleteAsync(world.Caller, "WEB-2", CancellationToken.None);
        var batch = Updates(
            Update("never", world.Member.PersonId) with { Title = "x" },
            Update("o-1", world.Member.PersonId) with { Title = "x" },
            Update("m-2", world.Member.PersonId) with { Title = "x" });

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", batch, CancellationToken.None);

        // Assert
        Assert.That(
            result.Value.Skipped.Select(s => (s.ExternalId, s.Reason)),
            Is.EqualTo(new[] { ("never", HistorySkipReasons.NotImported), ("o-1", HistorySkipReasons.OtherProject), ("m-2", HistorySkipReasons.Deleted) }));
    }

    [Test]
    public async Task UpdateItemsAsync_ItemTheCallerCannotSee_IsSkippedAsNotImportedAndNotChanged()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("WEB");
        await OwnItemsWorld.PublishAsync(_host, scenario, "WEB", blueprint => blueprint with
        {
            Roles = [.. blueprint.Roles, OwnItemsWorld.Role("manager_own", WorkPermissions.ProjectManage, WorkPermissions.ItemReadOwn)],
        });
        var manager = await scenario.MemberAsync("WEB", "manager_own");
        var other = await scenario.MemberAsync("WEB", "editor");
        await _host.History.ImportItemsAsync(
            scenario.Admin, "WEB", Batch(Row("h-1", other.PersonId, "別人的"), Row("c-1", manager.PersonId, "自己建立的")), CancellationToken.None);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            manager, "WEB", Updates(Update("h-1", other.PersonId) with { Title = "x" }, Update("c-1", other.PersonId) with { Title = "改了" }), CancellationToken.None);
        var hidden = (await _host.Items.GetAsync(scenario.Admin, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Skipped.Select(s => (s.ExternalId, s.Reason)), Is.EqualTo(new[] { ("h-1", HistorySkipReasons.NotImported) }));
            Assert.That(result.Value.Changed.Select(c => c.ExternalId), Is.EqualTo(new[] { "c-1" }));
            Assert.That(hidden.Title, Is.EqualTo("別人的"));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_CallerWithoutProjectManage_IsForbiddenAndNothingChanges()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Member, "WEB", Updates(Update("m-1", world.Member.PersonId) with { Title = "不行" }), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
            Assert.That((await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value.Title, Is.EqualTo("舊項目"));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_ArchivedProject_IsRejectedForTheWholeRequest()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await _host.Projects.ArchiveAsync(world.Scenario.Admin, "WEB", CancellationToken.None);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId) with { Title = "不行" }), CancellationToken.None);

        // Assert
        Assert.That((result.Failure?.Kind, result.Failure?.Code), Is.EqualTo((FailureKind.Conflict, WorkErrorCodes.ProjectArchived)));
    }

    [Test]
    public async Task UpdateItemsAsync_UnknownProject_IsNotFound()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "NOPE", Updates(Update("m-1", world.Member.PersonId) with { Title = "x" }), CancellationToken.None);

        // Assert
        Assert.That((result.Failure?.Kind, result.Failure?.Code), Is.EqualTo((FailureKind.NotFound, WorkErrorCodes.ProjectNotFound)));
    }

    [Test]
    public async Task UpdateItemsAsync_BadRequest_IsHistoryInvalidWithThePath()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var one = Update("m-1", world.Member.PersonId) with { Title = "x" };

        // Act
        var badSource = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", new HistoryItemUpdates { Source = "X", Updates = [one] }, CancellationToken.None);
        var empty = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(), CancellationToken.None);
        var tooMany = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates([.. Enumerable.Repeat(one, HistoryItemUpdates.MaxUpdates + 1)]), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(new[] { badSource, empty, tooMany }.Select(r => (r.Failure?.Code, Paths(r.Failure).Single())), Is.EqualTo(new[]
            {
                (WorkErrorCodes.HistoryInvalid, "source"), (WorkErrorCodes.HistoryInvalid, "updates"), (WorkErrorCodes.HistoryInvalid, "updates"),
            }));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_InvalidExternalIdOrTime_IsFailedOnThatRow()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var batch = Updates(
            Update("has space", world.Member.PersonId) with { Title = "x" },
            Update("m-1", world.Member.PersonId, WorkTestHost.StartTime.AddDays(2)) with { Title = "x" },
            Update("m-1", world.Member.PersonId, new DateTimeOffset(1999, 1, 1, 0, 0, 0, TimeSpan.Zero)) with { Title = "x" });

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", batch, CancellationToken.None);

        // Assert
        Assert.That(
            result.Value.Failed.Select(f => ProblemPaths(f.Problems).Single()),
            Is.EqualTo(new[] { "updates/0/external_id", "updates/1/at", "updates/2/at" }));
    }
}
