using System.Net;
using Kumi.Abstractions;
using Kumi.Api.Tests.Support;
using Kumi.Knowledge;
using Kumi.Work;
using static Kumi.Api.Tests.ProjectEndpointTests;

namespace Kumi.Api.Tests;

/// <summary>項目清單的 <c>site=</c> 條件與專案的「網站」欄端點（<c>GET /v1/projects/{key}/item-sites</c>）。</summary>
[TestFixture]
public sealed class SiteItemFilterEndpointTests
{
    private static readonly Guid FirstItem = Guid.Parse("0190a000-0000-7000-8000-0000000000f1");
    private static readonly Guid SecondItem = Guid.Parse("0190a000-0000-7000-8000-0000000000f2");

    [Test]
    public async Task ProjectList_Site_ReplacesItWithTheLinkedItemIdsAndKeepsOtherConditions()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Sites.OnLinkedItemIds = (_, _) => new List<Guid> { FirstItem, SecondItem };
        var queries = new List<WorkItemQuery>();
        factory.Modules.Items.OnList = (_, _, query) =>
        {
            queries.Add(query);
            return new WorkItemPage([], null);
        };
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/items?site=12&assignee=me");
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        var query = queries.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(query.ItemIds, Is.EqualTo(new[] { FirstItem, SecondItem }));
            Assert.That(query.AssigneeId, Is.EqualTo(TestUsers.Owner.PersonId));
            Assert.That(factory.Modules.Sites.Calls.Single(c => c.Name == "LinkedItemIdsAsync").Arguments, Is.EqualTo(new object[] { 12L }));
        }
    }

    [Test]
    public async Task CrossProjectList_Site_ReplacesItWithTheLinkedItemIds()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Sites.OnLinkedItemIds = (_, _) => new List<Guid> { FirstItem };
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync("/v1/items?site=12&project=WEB");
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        Assert.That(factory.Modules.Items.ListAcrossCalls.Single().Query.ItemIds, Is.EqualTo(new[] { FirstItem }));
    }

    [Test]
    public async Task List_WithoutSite_LeavesItemIdsNullAndDoesNotAskTheSiteService()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync("/v1/items");
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(factory.Modules.Items.ListAcrossCalls.Single().Query.ItemIds, Is.Null);
            Assert.That(factory.Modules.Sites.Calls, Is.Empty);
        }
    }

    [TestCase("/v1/projects/WEB/items?site=abc")]
    [TestCase("/v1/projects/WEB/items?site=0")]
    [TestCase("/v1/projects/WEB/items?site=-3")]
    [TestCase("/v1/projects/WEB/items?site=1&site=2")]
    [TestCase("/v1/items?site=1.5")]
    [TestCase("/v1/items?site=12x")]
    public async Task List_SiteNotAPositiveInteger_Returns422WithoutCallingTheEngine(string route)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync(route);

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.QueryInvalid);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(details.Single()?["path"]?.GetValue<string>(), Is.EqualTo("site"));
            Assert.That(factory.Modules.Items.ListAcrossCalls, Is.Empty);
            Assert.That(factory.Modules.Sites.Calls, Is.Empty);
        }
    }

    [TestCase("/v1/projects/WEB/items?site=99")]
    [TestCase("/v1/items?site=99")]
    public async Task List_SiteNotVisible_Returns422NotFoundMessageWithoutCallingTheEngine(string route)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Sites.OnLinkedItemIds = (_, number) => new Failure(FailureKind.NotFound, KnowledgeErrorCodes.SiteNotFound, "找不到");
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync(route);

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.QueryInvalid);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(details.Single()?["path"]?.GetValue<string>(), Is.EqualTo("site"));
            Assert.That(details.Single()?["message"]?.GetValue<string>(), Is.EqualTo("找不到這個網站。"));
            Assert.That(factory.Modules.Items.ListAcrossCalls, Is.Empty);
        }
    }

    [Test]
    public async Task ItemSites_ReturnsItemKeyAndSiteRefs()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Sites.OnListItemSites = (_, _) => new List<ItemSites>
        {
            new("WEB-3", [SiteSamples.Summary(), SiteSamples.Summary(13, "封存的站", url: null, archived: true)]),
        };
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/item-sites");
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        var expected = System.Text.Json.Nodes.JsonNode.Parse(
            """
            [{"itemKey":"WEB-3","sites":[
              {"number":12,"name":"Example 官網","url":"https://example.com","archivedAt":null},
              {"number":13,"name":"封存的站","url":null,"archivedAt":"2026-12-08T03:00:00Z"}]}]
            """);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(System.Text.Json.Nodes.JsonNode.DeepEquals(data, expected), Is.True, data?.ToJsonString());
            Assert.That(factory.Modules.Sites.Calls.Single().Arguments, Is.EqualTo(new object[] { "WEB" }));
        }
    }

    [Test]
    public async Task ItemSites_ProjectNotVisible_Returns404()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Sites.OnListItemSites = (_, _) => new Failure(FailureKind.NotFound, WorkErrorCodes.ProjectNotFound, "找不到這個專案。");
        using var client = await SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.GetAsync("/v1/projects/NOPE/item-sites");

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.NotFound, WorkErrorCodes.ProjectNotFound);
    }

    [Test]
    public async Task ItemSites_WithoutASession_Is401()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = factory.CreateApiClient();

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/item-sites");

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));
    }
}
