using System.Text.Json;
using Kumi.Abstractions;
using static Kumi.Work.Tests.History.HistorySupport;
using static Kumi.Work.Tests.History.HistorySyncSupport;

namespace Kumi.Work.Tests.History;

/// <summary>歷史同步改項目：每個欄位的改與清、什麼都沒變、署名與時間、事件標歷史。</summary>
[TestFixture]
public sealed class HistorySyncItemUpdateTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task UpdateItemsAsync_TitleAndDescription_AreChangedAndReportedWithBeforeAndAfter()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var update = Update("m-1", world.Member.PersonId) with { Title = "新標題", Description = "第一行\r\n第二行" };

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(update), CancellationToken.None);
        var item = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
            Assert.That(result.Value.Changed.Select(c => (c.ExternalId, c.ItemKey)), Is.EqualTo(new[] { ("m-1", "WEB-1") }));
            Assert.That(
                result.Value.Changed[0].Changes.Select(c => (c.Field, ActivityLog.Text(c.Before), ActivityLog.Text(c.After))),
                Is.EqualTo(new (string, string?, string?)[] { ("title", "\"舊項目\"", "\"新標題\""), ("description", null, "\"第一行\\n第二行\"") }));
            Assert.That((item.Title, item.Description), Is.EqualTo(("新標題", "第一行\n第二行")));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_AssigneePriorityDatesAndEstimate_AreSetThenCleared()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var set = Update("m-1", world.Member.PersonId) with
        {
            AssigneeId = world.Member.PersonId,
            Priority = Priority.High,
            StartDate = new DateOnly(2026, 12, 1),
            DueDate = new DateOnly(2026, 12, 20),
            Estimate = 2.5m,
        };
        var clear = Update("m-1", world.Member.PersonId, Past(0)) with
        {
            AssigneeId = (Guid?)null,
            Priority = Priority.None,
            StartDate = (DateOnly?)null,
            DueDate = (DateOnly?)null,
            Estimate = (decimal?)null,
        };

        // Act
        var first = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(set), CancellationToken.None);
        var afterSet = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;
        var second = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(clear), CancellationToken.None);
        var afterClear = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first.Value.Changed[0].Changes.Select(c => c.Field), Is.EqualTo(new[] { "assigneeId", "priority", "startDate", "dueDate", "estimate" }));
            Assert.That(
                first.Value.Changed[0].Changes.Select(c => (ActivityLog.Text(c.Before), ActivityLog.Text(c.After))),
                Is.EqualTo(new (string?, string?)[]
                {
                    (null, $"\"{world.Member.PersonId:D}\""), ("\"none\"", "\"high\""), (null, "\"2026-12-01\""), (null, "\"2026-12-20\""), (null, "2.5"),
                }));
            Assert.That((afterSet.AssigneeId, afterSet.Priority, afterSet.StartDate, afterSet.DueDate, afterSet.Estimate), Is.EqualTo((world.Member.PersonId, Priority.High, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 20), 2.5m)));
            Assert.That(second.Value.Changed[0].Changes.Select(c => ActivityLog.Text(c.After)), Is.EqualTo(new string?[] { null, "\"none\"", null, null, null }));
            Assert.That((afterClear.AssigneeId, afterClear.Priority, afterClear.StartDate, afterClear.DueDate, afterClear.Estimate), Is.EqualTo(((Guid?)null, Priority.None, (DateOnly?)null, (DateOnly?)null, (decimal?)null)));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_CustomFields_AreSetAndClearedWithTheirOwnNames()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var set = Update("m-1", world.Member.PersonId) with { Fields = Scenario.Fields(("category", "bug"), ("summary", "摘要")) };
        var clear = Update("m-1", world.Member.PersonId, Past(0)) with { Fields = new Dictionary<string, JsonElement> { ["summary"] = JsonSerializer.SerializeToElement<string?>(null) } };

        // Act
        var first = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(set), CancellationToken.None);
        var second = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(clear), CancellationToken.None);
        var item = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(first.Value.Changed[0].Changes.Select(c => (c.Field, ActivityLog.Text(c.Before), ActivityLog.Text(c.After))),
                Is.EqualTo(new (string, string?, string?)[] { ("fields.category", null, "\"bug\""), ("fields.summary", null, "\"摘要\"") }));
            Assert.That(second.Value.Changed[0].Changes.Select(c => (c.Field, ActivityLog.Text(c.Before), ActivityLog.Text(c.After))),
                Is.EqualTo(new (string, string?, string?)[] { ("fields.summary", "\"摘要\"", null) }));
            Assert.That(item.Fields.Keys, Is.EqualTo(new[] { "category" }));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_Parent_IsMovedByExternalIdAndToTheTopLevelWithNull()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);
        await _host.History.ImportItemsAsync(
            world.Caller, "WEB", Batch(Row("t-2", world.Member.PersonId, "另一個任務").OfType("task")), CancellationToken.None);
        var move = Update("s-1", world.Member.PersonId) with { ParentExternalId = "t-2" };
        var toTop = Update("s-1", world.Member.PersonId, Past(0)) with { ParentExternalId = (string?)null };

        // Act
        var moved = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(move), CancellationToken.None);
        var parentOfSub = (await _host.Items.GetAsync(world.Caller, "WEB-3", CancellationToken.None)).Value.ParentKey;
        var unparented = await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(toTop), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(moved.Value.Changed[0].Changes.Select(c => (c.Field, ActivityLog.Text(c.Before), ActivityLog.Text(c.After))), Is.EqualTo(new (string, string?, string?)[] { ("parent", "\"WEB-2\"", "\"WEB-4\"") }));
            Assert.That(parentOfSub, Is.EqualTo("WEB-4"));
            Assert.That(unparented.Value.Changed[0].Changes.Select(c => (c.Field, ActivityLog.Text(c.Before), ActivityLog.Text(c.After))), Is.EqualTo(new (string, string?, string?)[] { ("parent", "\"WEB-4\"", null) }));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_ParentThatWouldFormACycle_IsFailed()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("t-1", world.Member.PersonId) with { ParentExternalId = "s-1" }), CancellationToken.None);

        // Assert
        Assert.That(result.Value.Failed.Single().Problems.Select(p => (p.Code, p.Path)), Is.EqualTo(new[] { (WorkErrorCodes.ItemParentCycle, "updates/0/parent") }));
    }

    [Test]
    public async Task UpdateItemsAsync_ParentExternalIdNeverImported_IsFailedOnThatField()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("s-1", world.Member.PersonId) with { ParentExternalId = "nope" }), CancellationToken.None);

        // Assert
        Assert.That(ProblemPaths(result.Value.Failed.Single().Problems), Is.EqualTo(new[] { "updates/0/parent_external_id" }));
    }

    [Test]
    public async Task UpdateItemsAsync_ParentImportedInAnotherProject_IsFailedWithoutRevealingItsKey()
    {
        // Arrange
        var world = await AgencyWorldAsync(_host);
        await world.Scenario.CreateProjectAsync("OPS", Scenario.AgencyProject);
        var opsMember = await world.Scenario.MemberAsync("OPS", "project_manager");
        await _host.History.ImportItemsAsync(world.Caller, "OPS", Batch(Row("o-1", opsMember.PersonId).OfType("requirement")), CancellationToken.None);

        // Act
        var result = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("t-1", world.Member.PersonId) with { ParentExternalId = "o-1" }), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ProblemPaths(result.Value.Failed.Single().Problems), Is.EqualTo(new[] { "updates/0/parent_external_id" }));
            Assert.That(Messages(result.Value.Failed.Single().Problems.Select(p => new Failure(FailureKind.Invalid, p.Code, p.Message) { Details = [p] }).First()), Has.None.Contain("OPS-1"));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_ValuesAlreadyThereOrResent_AreUnchangedAndLeaveNoActivityOrEvent()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var update = Update("m-1", world.Member.PersonId) with { Title = "新標題", Description = "a\r\nb", Priority = Priority.Low };
        await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(update), CancellationToken.None);
        var activitiesBefore = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Count;
        var eventsBefore = (await EventFeed.OfAsync(_host, world.Scenario)).Count;
        var item = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Act
        var again = await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(update with { Description = "a\nb", At = Past(0) }, Update("m-1", world.Member.PersonId)), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(again.Value.Changed, Is.Empty);
            Assert.That(again.Value.Unchanged, Is.EqualTo(new[] { new HistoryItemRef("m-1", "WEB-1"), new HistoryItemRef("m-1", "WEB-1") }));
            Assert.That((await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Count, Is.EqualTo(activitiesBefore));
            Assert.That((await EventFeed.OfAsync(_host, world.Scenario)).Count, Is.EqualTo(eventsBefore));
            Assert.That((await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value.UpdatedAt, Is.EqualTo(item.UpdatedAt));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_Change_LeavesAnActivityBySignerAtTheGivenTimeMarkedAsImported()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var at = Past(2).AddMilliseconds(345);

        // Act
        await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId, at) with { Title = "新標題" }), CancellationToken.None);
        var activity = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.Kind == ActivityKind.Updated);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((activity.ActorId, activity.At, activity.ImportedFrom), Is.EqualTo((world.Member.PersonId, at, "monday")));
            Assert.That(ActivityLog.Shapes(activity), Is.EqualTo(new (string, string?, string?)[] { ("title", "\"舊項目\"", "\"新標題\"") }));
        }
    }

    [Test]
    public async Task UpdateItemsAsync_UpdatedAt_IsTheLaterOfCurrentAndGivenTime()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var createdAt = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value.UpdatedAt;
        var later = Past(3);
        var earlier = createdAt.AddDays(-5);

        // Act
        await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId, later) with { Title = "晚的" }), CancellationToken.None);
        var afterLater = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value.UpdatedAt;
        await _host.HistorySync.UpdateItemsAsync(world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId, earlier) with { Title = "更早的" }), CancellationToken.None);
        var afterEarlier = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value.UpdatedAt;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(afterLater, Is.EqualTo(later));
            Assert.That(afterEarlier, Is.EqualTo(later), "比現在的更早的時間不會讓 updatedAt 倒退");
        }
    }

    [Test]
    public async Task UpdateItemsAsync_Change_WritesAnUpdatedEventMarkedAsHistory()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        await _host.HistorySync.UpdateItemsAsync(
            world.Caller, "WEB", Updates(Update("m-1", world.Member.PersonId) with { Title = "新標題", AssigneeId = world.Member.PersonId }), CancellationToken.None);
        var last = await EventFeed.LastAsync(_host, world.Scenario);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(last.Kind, Is.EqualTo(WorkEventKind.ItemUpdated));
            Assert.That((last.Item.History, last.Item.Imported, last.ActorPersonId), Is.EqualTo((true, true, world.Member.PersonId)));
            Assert.That(last.Item.ChangedFields, Is.EquivalentTo(new[] { "title", "assignee" }));
            Assert.That(last.Item.MentionedPersonIds, Is.Empty);
        }
    }
}
