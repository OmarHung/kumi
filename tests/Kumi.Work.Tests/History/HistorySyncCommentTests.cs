using Kumi.Abstractions;
using Kumi.Work.Tests.OwnItems;
using static Kumi.Work.Tests.History.HistorySupport;
using static Kumi.Work.Tests.History.HistorySyncSupport;

namespace Kumi.Work.Tests.History;

/// <summary>歷史同步改與刪留言：不看作者、舊內容留成版本、時間照給的、項目的 updatedAt 與留言的位置不動。</summary>
[TestFixture]
public sealed class HistorySyncCommentTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    [Test]
    public async Task EditCommentsAsync_ImportedComment_KeepsTheOldBodyAsARevisionAndSetsEditedAt()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var at = Past(2).AddMilliseconds(500);
        var itemBefore = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Act
        var result = await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("u-1", "新留言", at)), CancellationToken.None);
        var comment = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.Kind == ActivityKind.Commented && a.ReplyToId is null);
        var revisions = (await _host.Activity.ListCommentRevisionsAsync(world.Caller, "WEB-1", world.CommentId, CancellationToken.None)).Value;
        var itemAfter = (await _host.Items.GetAsync(world.Caller, "WEB-1", CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Edited.Select(e => (e.ExternalId, e.ItemKey, e.TargetId)), Is.EqualTo(new[] { ("u-1", "WEB-1", world.CommentId) }));
            Assert.That((comment.Comment, comment.EditedAt, comment.ActorId, comment.ImportedFrom), Is.EqualTo(("新留言", (DateTimeOffset?)at, world.Member.PersonId, "monday")));
            Assert.That(comment.At, Is.EqualTo(Past(20)), "時間軸的位置不動");
            Assert.That(revisions.Select(r => (r.Number, r.Body, r.IsCurrent)), Is.EqualTo(new[] { (2, "新留言", true), (1, "舊留言", false) }));
            Assert.That(revisions[0].At, Is.EqualTo(at));
            Assert.That(itemAfter.UpdatedAt, Is.EqualTo(itemBefore.UpdatedAt));
        }
    }

    [Test]
    public async Task EditCommentsAsync_TimeEarlierThanTheCommentOrThePreviousEdit_NeverMovesEditedAtBackwards()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("u-1", "第一次", Past(30))), CancellationToken.None);
        var afterFirst = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.Kind == ActivityKind.Commented && a.ReplyToId is null);
        await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("u-1", "第二次", Past(5))), CancellationToken.None);
        await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("u-1", "第三次", Past(10))), CancellationToken.None);
        var afterThird = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.Kind == ActivityKind.Commented && a.ReplyToId is null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(afterFirst.EditedAt, Is.EqualTo((DateTimeOffset?)Past(20)), "比留言本身還早：用留言的時間");
            Assert.That(afterThird.EditedAt, Is.EqualTo((DateTimeOffset?)Past(5)), "比上一次編輯還早：用上一次的時間");
            Assert.That(afterThird.Comment, Is.EqualTo("第三次"));
        }
    }

    [Test]
    public async Task EditCommentsAsync_Reply_IsEditedLikeAnyComment()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var result = await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("r-1", "新回覆")), CancellationToken.None);
        var reply = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.ReplyToId is not null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Edited.Select(e => e.ExternalId), Is.EqualTo(new[] { "r-1" }));
            Assert.That((reply.Comment, reply.ReplyToId), Is.EqualTo(("新回覆", (Guid?)world.CommentId)));
        }
    }

    [Test]
    public async Task EditCommentsAsync_SameBodyOrSentAgain_IsUnchangedWithoutANewRevisionOrEvent()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("u-1", "新留言")), CancellationToken.None);
        var eventsBefore = (await EventFeed.OfAsync(_host, world.Scenario)).Count;

        // Act
        var again = await _host.HistorySync.EditCommentsAsync(
            world.Caller, "WEB", Edits(Edit("u-1", "  新留言  ", Past(0)), Edit("r-1", "舊回覆", Past(0))), CancellationToken.None);
        var revisions = (await _host.Activity.ListCommentRevisionsAsync(world.Caller, "WEB-1", world.CommentId, CancellationToken.None)).Value;

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(again.Value.Edited, Is.Empty);
            Assert.That(again.Value.Unchanged.Select(e => e.ExternalId), Is.EqualTo(new[] { "u-1", "r-1" }));
            Assert.That(revisions, Has.Count.EqualTo(2));
            Assert.That((await EventFeed.OfAsync(_host, world.Scenario)).Count, Is.EqualTo(eventsBefore));
        }
    }

    [Test]
    public async Task EditCommentsAsync_Edit_WritesACommentEditedEventMarkedAsHistoryWithNoMentions()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var mention = EventFeed.Mention(world.Caller, "某人");

        // Act
        await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(Edit("u-1", $"{mention} 新留言")), CancellationToken.None);
        var last = await EventFeed.LastAsync(_host, world.Scenario);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(last.Kind, Is.EqualTo(WorkEventKind.ItemCommentEdited));
            Assert.That((last.Item.History, last.Item.Imported, last.Item.ActivityId, last.ActorPersonId), Is.EqualTo((true, true, (Guid?)world.CommentId, world.Member.PersonId)));
            Assert.That(last.Item.MentionedPersonIds, Is.Empty, "歷史不補發提及");
        }
    }

    [Test]
    public async Task EditCommentsAsync_DeletedCommentOrItemOrUnknownId_IsSkippedWithItsReason()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await _host.History.ImportItemsAsync(world.Caller, "WEB", Batch(Row("m-2", world.Member.PersonId)), CancellationToken.None);
        await _host.History.ImportCommentsAsync(world.Caller, "WEB", Comments(Comment("u-2", "m-2", world.Member.PersonId)), CancellationToken.None);
        await _host.HistorySync.DeleteCommentsAsync(world.Caller, "WEB", Deletions(Deletion("u-1", world.Member.PersonId)), CancellationToken.None);
        await _host.Items.DeleteAsync(world.Caller, "WEB-2", CancellationToken.None);
        await world.Scenario.CreateProjectAsync("OPS");
        var opsMember = await world.Scenario.MemberAsync("OPS", "editor");
        await _host.History.ImportItemsAsync(world.Scenario.Admin, "OPS", Batch(Row("o-1", opsMember.PersonId)), CancellationToken.None);
        await _host.History.ImportCommentsAsync(world.Scenario.Admin, "OPS", Comments(Comment("o-u", "o-1", opsMember.PersonId)), CancellationToken.None);

        // Act
        var result = await _host.HistorySync.EditCommentsAsync(
            world.Caller, "WEB", Edits(Edit("u-1", "x"), Edit("u-2", "x"), Edit("o-u", "x"), Edit("never", "x")), CancellationToken.None);

        // Assert
        Assert.That(
            result.Value.Skipped.Select(s => (s.ExternalId, s.Reason)),
            Is.EqualTo(new[]
            {
                ("u-1", HistorySkipReasons.Deleted), ("u-2", HistorySkipReasons.ItemDeleted), ("o-u", HistorySkipReasons.OtherProject), ("never", HistorySkipReasons.NotImported),
            }));
    }

    [Test]
    public async Task EditAndDeleteCommentsAsync_CommentOnAnItemTheCallerCannotSee_IsSkippedAsNotImportedAndNotChanged()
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
        await _host.History.ImportItemsAsync(scenario.Admin, "WEB", Batch(Row("h-1", other.PersonId, "別人的")), CancellationToken.None);
        await _host.History.ImportCommentsAsync(scenario.Admin, "WEB", Comments(Comment("u-1", "h-1", other.PersonId, "原本的")), CancellationToken.None);

        // Act
        var edited = await _host.HistorySync.EditCommentsAsync(manager, "WEB", Edits(Edit("u-1", "改了")), CancellationToken.None);
        var deleted = await _host.HistorySync.DeleteCommentsAsync(manager, "WEB", Deletions(Deletion("u-1", other.PersonId)), CancellationToken.None);
        var comment = (await ActivityLog.AllAsync(_host, scenario.Admin, "WEB-1")).Single(a => a.Kind == ActivityKind.Commented);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(edited.Value.Skipped.Select(s => s.Reason), Is.EqualTo(new[] { HistorySkipReasons.NotImported }));
            Assert.That(deleted.Value.Skipped.Select(s => s.Reason), Is.EqualTo(new[] { HistorySkipReasons.NotImported }));
            Assert.That((comment.Comment, comment.DeletedAt), Is.EqualTo(("原本的", (DateTimeOffset?)null)));
        }
    }

    [Test]
    public async Task EditCommentsAsync_InvalidBodyOrTime_IsFailedOnThatRowAndOthersAreApplied()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var batch = Edits(Edit("u-1", "   "), Edit("r-1", "新回覆", WorkTestHost.StartTime.AddDays(3)), Edit("r-1", "好的回覆"));

        // Act
        var result = await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", batch, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Failed.Select(f => (f.ExternalId, ProblemPaths(f.Problems).Single())), Is.EqualTo(new[] { ("u-1", "edits/0/body"), ("r-1", "edits/1/at") }));
            Assert.That(result.Value.Edited.Select(e => e.ExternalId), Is.EqualTo(new[] { "r-1" }));
        }
    }

    [Test]
    public async Task EditCommentsAsync_TooManyRevisions_IsFailedWithTheOrdinaryCode()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var edits = Enumerable.Range(1, WorkRules.MaxCommentRevisions).Select(n => Edit("u-1", $"第 {n} 版", Past(2).AddMinutes(n))).ToArray();

        // Act
        var result = await _host.HistorySync.EditCommentsAsync(world.Caller, "WEB", Edits(edits), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.Edited, Has.Count.EqualTo(WorkRules.MaxCommentRevisions - 1));
            Assert.That(result.Value.Failed.Single().Problems.Select(p => p.Code), Is.EqualTo(new[] { WorkErrorCodes.CommentTooManyEdits }));
        }
    }

    [Test]
    public async Task EditCommentsAsync_RequestRules_AreTheSameAsTheOtherSyncEndpoints()
    {
        // Arrange
        var world = await WorldAsync(_host);

        // Act
        var forbidden = await _host.HistorySync.EditCommentsAsync(world.Member, "WEB", Edits(Edit("u-1", "x")), CancellationToken.None);
        var tooMany = await _host.HistorySync.EditCommentsAsync(
            world.Caller, "WEB", Edits([.. Enumerable.Repeat(Edit("u-1", "x"), HistoryCommentEdits.MaxEdits + 1)]), CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(forbidden.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
            Assert.That((tooMany.Failure?.Code, Paths(tooMany.Failure).Single()), Is.EqualTo((WorkErrorCodes.HistoryInvalid, "edits")));
        }
    }

    [Test]
    public async Task DeleteCommentsAsync_ImportedComment_IsHiddenInPlaceWithTheGivenPersonAndTime()
    {
        // Arrange
        var world = await WorldAsync(_host);
        var at = Past(2).AddMilliseconds(100);

        // Act
        var result = await _host.HistorySync.DeleteCommentsAsync(world.Caller, "WEB", Deletions(Deletion("u-1", world.Caller.PersonId, at)), CancellationToken.None);
        var comment = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.Kind == ActivityKind.Commented && a.ReplyToId is null);
        var last = await EventFeed.LastAsync(_host, world.Scenario);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
            Assert.That(result.Value.Deleted.Select(d => (d.ExternalId, d.ItemKey, d.TargetId)), Is.EqualTo(new[] { ("u-1", "WEB-1", world.CommentId) }));
            Assert.That((comment.DeletedAt, comment.DeletedBy, comment.Comment), Is.EqualTo(((DateTimeOffset?)at, (Guid?)world.Caller.PersonId, (string?)null)));
            Assert.That(comment.At, Is.EqualTo(Past(20)), "留言留在原位");
            Assert.That((last.Kind, last.Item.History, last.Item.Imported, last.Item.ActivityId), Is.EqualTo((WorkEventKind.ItemCommentDeleted, true, true, (Guid?)world.CommentId)));
        }
    }

    [Test]
    public async Task DeleteCommentsAsync_AlreadyDeletedSkippedAndFailedRows_AreReportedSeparately()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await _host.HistorySync.DeleteCommentsAsync(world.Caller, "WEB", Deletions(Deletion("u-1", world.Member.PersonId)), CancellationToken.None);
        var before = (await EventFeed.OfAsync(_host, world.Scenario)).Count;

        // Act
        var result = await _host.HistorySync.DeleteCommentsAsync(
            world.Caller, "WEB", Deletions(Deletion("u-1", world.Member.PersonId, Past(0)), Deletion("never", world.Member.PersonId), Deletion("r-1", world.Scenario.Person().PersonId)), CancellationToken.None);
        var reply = (await ActivityLog.AllAsync(_host, world.Caller, "WEB-1")).Single(a => a.ReplyToId is not null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Value.AlreadyDeleted.Select(d => d.ExternalId), Is.EqualTo(new[] { "u-1" }));
            Assert.That(result.Value.Skipped.Select(s => (s.ExternalId, s.Reason)), Is.EqualTo(new[] { ("never", HistorySkipReasons.NotImported) }));
            Assert.That(result.Value.Failed.Select(f => (f.ExternalId, ProblemPaths(f.Problems).Single())), Is.EqualTo(new[] { ("r-1", "deletions/2/deleted_by") }));
            Assert.That(reply.DeletedAt, Is.Null);
            Assert.That((await EventFeed.OfAsync(_host, world.Scenario)).Count, Is.EqualTo(before));
        }
    }

    [Test]
    public async Task DeleteCommentsAsync_ThenOrdinaryRestore_BringsTheCommentBack()
    {
        // Arrange
        var world = await WorldAsync(_host);
        await _host.HistorySync.DeleteCommentsAsync(world.Caller, "WEB", Deletions(Deletion("u-1", world.Member.PersonId)), CancellationToken.None);

        // Act
        var restored = await _host.Activity.RestoreCommentAsync(world.Caller, "WEB-1", world.CommentId, CancellationToken.None);

        // Assert
        Assert.That((restored.Value.DeletedAt, restored.Value.Comment), Is.EqualTo(((DateTimeOffset?)null, "舊留言")));
    }
}
