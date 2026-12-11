using System.Net;
using System.Text.Json.Nodes;
using Kumi.Abstractions;
using Kumi.Api.Tests.Support;
using Kumi.Work;

namespace Kumi.Api.Tests;

/// <summary>歷史匯入同步的四個端點：API 把請求轉成合約的型別、把結果與失敗轉成回應，規則由工作引擎判斷。</summary>
[TestFixture]
public sealed class HistorySyncEndpointTests
{
    private static readonly Guid Person = Guid.Parse("0190a000-0000-7000-8000-0000000000b1");
    private static readonly Guid Target = Guid.Parse("0190a000-0000-7000-8000-0000000000e1");

    [Test]
    public async Task ItemUpdates_Accepted_DistinguishesMissingFromNullAndReturnsTheChanges()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);
        factory.Modules.HistorySync.OnUpdates = (_, _, _) => new HistoryItemUpdatesResult(
            [new HistoryItemChange("1001", "WEB-12", [new HistoryFieldChange("dueDate", null, System.Text.Json.JsonSerializer.SerializeToElement("2026-12-20"))])],
            [new HistoryItemRef("1002", "WEB-13")],
            [new HistorySkip("1003", HistorySkipReasons.NotImported)],
            [new HistoryRowFailure("1004", [new FailureDetail(WorkErrorCodes.ImportInvalid, "updates/3/assignee", "不是專案成員。")])]);
        var body = new
        {
            source = "monday",
            updates = new object[]
            {
                new
                {
                    externalId = "1001", changedBy = Person, at = "2026-12-11T09:07:51+08:00", title = "新標題", assigneeId = (Guid?)null,
                    dueDate = "2026-12-20", state = "doing", priority = (string?)null, parentExternalId = "1000",
                    fields = new { client = "example_a", note = (string?)null },
                },
                new { externalId = "1002", changedBy = Person, at = "2026-12-11T01:07:51Z" },
            },
        };

        // Act
        using var response = await client.PostAsync("/v1/projects/WEB/history/item-updates", ApiRequests.Json(body));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
        var (actor, projectKey, updates) = factory.Modules.HistorySync.UpdateCalls.Single();

        // Assert
        var first = updates.Updates[0];
        var second = updates.Updates[1];
        using (Assert.EnterMultipleScope())
        {
            Assert.That((actor, projectKey, updates.Source, updates.Updates.Count), Is.EqualTo((TestUsers.Owner.ToActor(), "WEB", "monday", 2)));
            Assert.That((first.ExternalId, first.ChangedBy, first.At), Is.EqualTo(("1001", Person, new DateTimeOffset(2026, 12, 11, 9, 7, 51, TimeSpan.FromHours(8)))));
            Assert.That((first.Title.HasValue, first.Title.Value, first.State.Value, first.ParentExternalId.Value), Is.EqualTo((true, "新標題", "doing", "1000")));
            Assert.That((first.AssigneeId.HasValue, first.AssigneeId.Value), Is.EqualTo((true, (Guid?)null)));
            Assert.That((first.Priority.HasValue, first.Priority.Value), Is.EqualTo((true, Priority.None)), "給 null 的優先度當成 none");
            Assert.That(first.DueDate.Value, Is.EqualTo(new DateOnly(2026, 12, 20)));
            Assert.That((first.Description.HasValue, first.StartDate.HasValue, first.Estimate.HasValue), Is.EqualTo((false, false, false)));
            Assert.That(first.Fields.Keys, Is.EquivalentTo(new[] { "client", "note" }));
            Assert.That(first.Fields["note"].ValueKind, Is.EqualTo(System.Text.Json.JsonValueKind.Null));
            Assert.That((second.Title.HasValue, second.State.HasValue, second.Fields), Is.EqualTo((false, false, new Dictionary<string, System.Text.Json.JsonElement>())));
            Assert.That(data?.AsObject().Select(p => p.Key), Is.EquivalentTo(new[] { "changed", "unchanged", "skipped", "failed" }));
            Assert.That(data?["changed"]?[0]?.ToJsonString(), Is.EqualTo(
                """{"externalId":"1001","itemKey":"WEB-12","changes":[{"field":"dueDate","before":null,"after":"2026-12-20"}]}"""));
            Assert.That(data?["unchanged"]?[0]?.ToJsonString(), Is.EqualTo("""{"externalId":"1002","itemKey":"WEB-13"}"""));
            Assert.That(data?["skipped"]?[0]?.ToJsonString(), Is.EqualTo("""{"externalId":"1003","reason":"not_imported"}"""));
            Assert.That(JsonNode.DeepEquals(data?["failed"]?[0], JsonNode.Parse(
                """{"externalId":"1004","problems":[{"code":"item.import_invalid","path":"updates/3/assignee","message":"不是專案成員。"}]}""")), Is.True);
        }
    }

    [Test]
    public async Task ItemDeletions_Accepted_PassesTheRowsAndReturnsTheTargets()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);
        var body = new { source = "monday", deletions = new[] { new { externalId = "1001", deletedBy = Person, at = "2026-12-11T01:07:51Z" } } };

        // Act
        using var response = await client.PostAsync("/v1/projects/WEB/history/item-deletions", ApiRequests.Json(body));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
        var (actor, projectKey, deletions) = factory.Modules.HistorySync.ItemDeletionCalls.Single();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((actor, projectKey, deletions.Source), Is.EqualTo((TestUsers.Owner.ToActor(), "WEB", "monday")));
            Assert.That(deletions.Deletions.Select(d => (d.ExternalId, d.DeletedBy, d.At)),
                Is.EqualTo(new[] { ("1001", Person, new DateTimeOffset(2026, 12, 11, 1, 7, 51, TimeSpan.Zero)) }));
            Assert.That(data?.AsObject().Select(p => p.Key), Is.EquivalentTo(new[] { "deleted", "alreadyDeleted", "skipped", "failed" }));
            Assert.That(data?["deleted"]?[0]?.ToJsonString(), Is.EqualTo(
                $$"""{"externalId":"1001","itemKey":"WEB-1","targetId":"{{Target}}"}"""));
        }
    }

    [Test]
    public async Task CommentEdits_Accepted_PassesTheRowsAndReturnsTheTargets()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);
        var body = new { source = "monday", edits = new[] { new { externalId = "u-1", body = "改過的", at = "2026-12-11T01:07:51Z" } } };

        // Act
        using var response = await client.PostAsync("/v1/projects/WEB/history/comment-edits", ApiRequests.Json(body));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);
        var (_, projectKey, edits) = factory.Modules.HistorySync.EditCalls.Single();

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That((projectKey, edits.Source), Is.EqualTo(("WEB", "monday")));
            Assert.That(edits.Edits.Select(e => (e.ExternalId, e.Body)), Is.EqualTo(new[] { ("u-1", "改過的") }));
            Assert.That(data?.AsObject().Select(p => p.Key), Is.EquivalentTo(new[] { "edited", "unchanged", "skipped", "failed" }));
            Assert.That(data?["edited"]?[0]?["targetId"]?.GetValue<string>(), Is.EqualTo(Target.ToString()));
        }
    }

    [Test]
    public async Task CommentDeletions_Accepted_PassesTheRowsAndReturnsTheTargets()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);
        var body = new { source = "monday", deletions = new[] { new { externalId = "u-1", deletedBy = Person, at = "2026-12-11T01:07:51Z" } } };

        // Act
        using var response = await client.PostAsync("/v1/projects/WEB/history/comment-deletions", ApiRequests.Json(body));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(factory.Modules.HistorySync.CommentDeletionCalls.Single().Deletions.Deletions.Select(d => d.ExternalId), Is.EqualTo(new[] { "u-1" }));
            Assert.That(factory.Modules.HistorySync.ItemDeletionCalls, Is.Empty);
            Assert.That(data?["deleted"]?[0]?["externalId"]?.GetValue<string>(), Is.EqualTo("u-1"));
        }
    }

    [TestCase("item-updates", FailureKind.Conflict, WorkErrorCodes.ProjectArchived, HttpStatusCode.Conflict)]
    [TestCase("item-deletions", FailureKind.Forbidden, WorkErrorCodes.Forbidden, HttpStatusCode.Forbidden)]
    [TestCase("comment-edits", FailureKind.NotFound, WorkErrorCodes.ProjectNotFound, HttpStatusCode.NotFound)]
    [TestCase("comment-deletions", FailureKind.Invalid, WorkErrorCodes.HistoryInvalid, HttpStatusCode.UnprocessableEntity)]
    public async Task Sync_ModuleFails_MapsTheFailureToTheStatusCodeAndTheDetailPaths(
        string route, FailureKind kind, string code, HttpStatusCode expected)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        var failure = new Failure(kind, code, "失敗") { Details = [new FailureDetail(code, "updates", "至少要有一筆。")] };
        factory.Modules.HistorySync.OnUpdates = (_, _, _) => failure;
        factory.Modules.HistorySync.OnItemDeletions = (_, _, _) => failure;
        factory.Modules.HistorySync.OnEdits = (_, _, _) => failure;
        factory.Modules.HistorySync.OnCommentDeletions = (_, _, _) => failure;
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync($"/v1/projects/WEB/history/{route}", ApiRequests.Json(new { source = "monday" }));

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, expected, code);
        Assert.That(details.Select(d => d?["path"]?.GetValue<string>()), Is.EqualTo(new[] { "updates" }));
    }

    [Test]
    public async Task ItemUpdates_RowFailureWithDetails_Returns422WithTheRowPaths()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.HistorySync.OnUpdates = (_, _, _) => new Failure(FailureKind.Invalid, WorkErrorCodes.HistoryInvalid, "有問題")
        {
            Details = [new FailureDetail(WorkErrorCodes.HistoryInvalid, "source", "來源不合格。")],
        };
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync("/v1/projects/WEB/history/item-updates", ApiRequests.Json(new { source = "", updates = Array.Empty<object>() }));

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.HistoryInvalid);
        Assert.That(details.Select(d => d?["path"]?.GetValue<string>()), Is.EqualTo(new[] { "source" }));
    }

    [TestCase("item-updates", """{"source":"monday","updates":[{"externalId":"1","at":"2026-12-11T01:07:51Z"}]}""")]
    [TestCase("item-updates", """{"source":"monday","updates":[{"externalId":"1","changedBy":"0190a000-0000-7000-8000-0000000000b1","at":"2026-12-11T01:07:51"}]}""")]
    [TestCase("item-deletions", """{"source":"monday","deletions":[{"externalId":"1","at":"2026-12-11T01:07:51Z"}]}""")]
    [TestCase("comment-edits", """{"source":"monday","edits":[{"externalId":"1","at":"2026-12-11T01:07:51Z"}]}""")]
    [TestCase("comment-deletions", """{"source":"monday","deletions":[{"externalId":"1","deletedBy":"0190a000-0000-7000-8000-0000000000b1","at":1}]}""")]
    public async Task Sync_RowMissingARequiredFieldOrWithABadTime_IsA400AndDoesNotCallTheModule(string route, string json)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync($"/v1/projects/WEB/history/{route}", new StringContent(json, System.Text.Encoding.UTF8, "application/json"));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.BadRequest, ApiErrorCodes.BadRequest);
        var sync = factory.Modules.HistorySync;
        Assert.That(sync.UpdateCalls.Count + sync.ItemDeletionCalls.Count + sync.EditCalls.Count + sync.CommentDeletionCalls.Count, Is.Zero);
    }

    [TestCase("item-updates")]
    [TestCase("item-deletions")]
    [TestCase("comment-edits")]
    [TestCase("comment-deletions")]
    public async Task Sync_WithoutProjectManage_Returns403AndReadsNoBodyBytes(string route)
    {
        // Arrange
        CountingStream? counter = null;
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing(), new ApiFactoryOptions { WrapRequestBody = body => counter = new CountingStream(body) });
        factory.Modules.Access.OnFindVisible = (_, key) =>
            new ProjectAccessSummary(FakeWorkAccessQueries.ProjectId, key.ToUpperInvariant(), "範例專案", false, [WorkPermissions.ItemRead, WorkPermissions.ItemCreate]);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PostAsync($"/v1/projects/WEB/history/{route}", ApiRequests.Json(new { source = "example" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, WorkErrorCodes.Forbidden);
        Assert.That(counter?.BytesRead ?? 0, Is.Zero);
    }

    [TestCase("item-updates")]
    [TestCase("item-deletions")]
    [TestCase("comment-edits")]
    [TestCase("comment-deletions")]
    public async Task Sync_ProjectNotVisible_Returns404ProjectNotFound(string route)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Access.OnFindVisible = (_, _) => null;
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PostAsync($"/v1/projects/WEB/history/{route}", ApiRequests.Json(new { source = "example" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.NotFound, WorkErrorCodes.ProjectNotFound);
    }
}
