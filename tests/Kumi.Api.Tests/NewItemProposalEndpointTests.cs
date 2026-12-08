using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Kumi.Abstractions;
using Kumi.Ai;
using Kumi.Api.Live;
using Kumi.Api.Tests.Support;
using Kumi.Work;

namespace Kumi.Api.Tests;

/// <summary>AI 助理的新增項目建議端點：形狀、錯誤碼、只能用 Cookie。規則（誰能套用、順序、不重複建立）在 AI 模組的測試。</summary>
[TestFixture]
public sealed class NewItemProposalEndpointTests
{
    private static readonly string Route = $"/v1/ai/new-item-proposals/{FakeNewItemProposals.ProposalId}";

    private const string PendingJson = """
        {"id":"55555555-5555-5555-5555-555555555555","projectKey":"WEB",
         "items":[
           {"ref":"epic","type":"epic","title":"搬遷","description":null,"assigneeId":null,"priority":"high","startDate":null,"dueDate":null,"estimate":3.5,"parentKey":null,"parentRef":null,"cycleId":null,"milestoneId":null,"fields":{},"attachments":[{"attachmentId":"77777777-7777-7777-7777-777777777777","fileName":"截圖.png","sizeBytes":2048}]},
           {"ref":null,"type":"task","title":"盤點資源","description":null,"assigneeId":"66666666-6666-6666-6666-666666666666","priority":null,"startDate":null,"dueDate":null,"estimate":null,"parentKey":null,"parentRef":"epic","cycleId":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa","milestoneId":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb","fields":{"area":"infra"},"attachments":[]}],
         "createdKeys":[null,null],"status":"pending","createdAt":"2026-11-26T03:00:00Z","decidedAt":null,"error":null,
         "addMembers":[{"personId":"66666666-6666-6666-6666-666666666666","role":"contributor","displayName":"新人","roleName":"執行者"}]}
        """;

    private sealed class RecordingNotifier : ILiveNotifier
    {
        public List<IReadOnlyCollection<Guid>?> AccessChanges { get; } = [];

        public Task InboxChangedAsync(Guid personId, CancellationToken cancellationToken) => Task.CompletedTask;

        public Task InboxChangedAsync(IReadOnlyCollection<Guid> personIds, CancellationToken cancellationToken) => Task.CompletedTask;

        public void AccessChanged(IReadOnlyCollection<Guid>? personIds) => AccessChanges.Add(personIds);
    }

    private static ApiFactory NewFactory(RecordingNotifier notifier) => new(
        FakeBlueprintValidator.Passing(),
        new ApiFactoryOptions { ConfigureServices = services => services.AddSingleton<ILiveNotifier>(notifier) });

    [Test]
    public async Task Apply_WithAddMembers_RecalculatesTheAddedPeoplesConnections()
    {
        // Arrange
        var notifier = new RecordingNotifier();
        using var factory = NewFactory(notifier);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.PostAsync(Route + "/apply", null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(notifier.AccessChanges.Single(), Is.EqualTo(new[] { FakeNewItemProposals.AddedPersonId }));
        }
    }

    [Test]
    public async Task Apply_WithAddMembersButFailed_StillRecalculatesBecauseSomeoneMayAlreadyBeAdded()
    {
        // Arrange
        var notifier = new RecordingNotifier();
        using var factory = NewFactory(notifier);
        factory.Modules.NewItemProposals.OnApply = _ => new Failure(FailureKind.Invalid, WorkErrorCodes.TransitionNotAllowed, "不行");
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.PostAsync(Route + "/apply", null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.UnprocessableEntity));
            Assert.That(notifier.AccessChanges.Single(), Is.EqualTo(new[] { FakeNewItemProposals.AddedPersonId }));
        }
    }

    [Test]
    public async Task Apply_WithoutAddMembers_NotifiesNobody()
    {
        // Arrange
        var notifier = new RecordingNotifier();
        using var factory = NewFactory(notifier);
        factory.Modules.NewItemProposals.OnGet = _ => FakeNewItemProposals.Proposal() with { AddMembers = [] };
        factory.Modules.NewItemProposals.OnApply = _ => FakeNewItemProposals.Proposal(NewItemProposalStatus.Applied) with { AddMembers = [] };
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.PostAsync(Route + "/apply", null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(notifier.AccessChanges, Is.Empty);
        }
    }

    [Test]
    public async Task Get_ReturnsTheProposalInTheContractShapeForTheSignedInPerson()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.GetAsync(Route);
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(JsonNode.DeepEquals(data, JsonNode.Parse(PendingJson)), Is.True, data?.ToJsonString());
            Assert.That(factory.Modules.NewItemProposals.Calls.Single(), Is.EqualTo(("get", TestUsers.Member.ToActor(), FakeNewItemProposals.ProposalId)));
        }
    }

    [Test]
    public async Task Apply_ReturnsTheAppliedProposalWithCreatedKeysAndTheError()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.PostAsync(Route + "/apply", null);
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(data?["status"]?.GetValue<string>(), Is.EqualTo("applied"));
            Assert.That(data?["createdKeys"]?[0]?.GetValue<string>(), Is.EqualTo("WEB-13"));
            Assert.That(data?["createdKeys"]?[1], Is.Null);
            Assert.That(data?["error"]?.GetValue<string>(), Does.Contain("上層沒有建立成功"));
            Assert.That(factory.Modules.NewItemProposals.Calls.Select(call => call.Action), Is.EqualTo(new[] { "get", "apply" }), "先讀一次，才知道失敗時有沒有 addMembers");
        }
    }

    [Test]
    public async Task Get_ApplyingProposal_IsWrittenInLowerCase()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.NewItemProposals.OnGet = _ => FakeNewItemProposals.Proposal(NewItemProposalStatus.Applying);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync(Route);
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        Assert.That(data?["status"]?.GetValue<string>(), Is.EqualTo("applying"));
    }

    [Test]
    public async Task Dismiss_ReturnsTheDismissedProposal()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Member);

        // Act
        using var response = await client.PostAsync(Route + "/dismiss", null);
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(data?["status"]?.GetValue<string>(), Is.EqualTo("dismissed"));
            Assert.That(factory.Modules.NewItemProposals.Calls.Single().Action, Is.EqualTo("dismiss"));
        }
    }

    [TestCase("GET", "", FailureKind.NotFound, AiErrorCodes.NewItemProposalNotFound, HttpStatusCode.NotFound)]
    [TestCase("POST", "/apply", FailureKind.NotFound, AiErrorCodes.NewItemProposalNotFound, HttpStatusCode.NotFound)]
    [TestCase("POST", "/apply", FailureKind.Conflict, AiErrorCodes.NewItemProposalClosed, HttpStatusCode.Conflict)]
    [TestCase("POST", "/apply", FailureKind.Forbidden, WorkErrorCodes.Forbidden, HttpStatusCode.Forbidden)]
    [TestCase("POST", "/apply", FailureKind.Invalid, WorkErrorCodes.TransitionNotAllowed, HttpStatusCode.UnprocessableEntity)]
    [TestCase("POST", "/dismiss", FailureKind.NotFound, AiErrorCodes.NewItemProposalNotFound, HttpStatusCode.NotFound)]
    [TestCase("POST", "/dismiss", FailureKind.Conflict, AiErrorCodes.NewItemProposalClosed, HttpStatusCode.Conflict)]
    public async Task Failures_AreReturnedWithTheModulesCodeAndStatus(
        string method, string suffix, FailureKind kind, string code, HttpStatusCode status)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        var failure = new Failure(kind, code, "原因說明");
        factory.Modules.NewItemProposals.OnGet = _ => failure;
        factory.Modules.NewItemProposals.OnApply = _ => failure;
        factory.Modules.NewItemProposals.OnDismiss = _ => failure;
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), Route + suffix));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, status, code);
    }

    [Test]
    public async Task Route_IdThatIsNotAGuid_Is404WithoutCallingTheModule()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync("/v1/ai/new-item-proposals/not-a-guid");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.NotFound));
            Assert.That(factory.Modules.NewItemProposals.Calls, Is.Empty);
        }
    }

    [TestCase("GET", "")]
    [TestCase("POST", "/apply")]
    [TestCase("POST", "/dismiss")]
    public async Task EveryEndpoint_PersonalAccessToken_IsRefusedBecauseItsWebOnly(string method, string suffix)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        var secret = factory.Modules.AccessTokens.Issue(
            TestUsers.Owner, Kumi.Identity.AccessTokenScope.ItemsRead, Kumi.Identity.AccessTokenScope.ItemsWrite,
            Kumi.Identity.AccessTokenScope.BlueprintRead, Kumi.Identity.AccessTokenScope.BlueprintWrite);
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), Route + suffix);
        request.Headers.Authorization = new("Bearer", secret);

        // Act
        using var response = await client.SendAsync(request);

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, ApiErrorCodes.InsufficientScope);
        Assert.That(factory.Modules.NewItemProposals.Calls, Is.Empty);
    }

    [Test]
    public async Task Get_NotSignedIn_Is401()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = factory.CreateClient();

        // Act
        using var response = await client.SendAsync(new HttpRequestMessage(HttpMethod.Get, Route));

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
    }
}
