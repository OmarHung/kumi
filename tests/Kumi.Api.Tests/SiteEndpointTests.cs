using System.Net;
using System.Text.Json.Nodes;
using Kumi.Abstractions;
using Kumi.Api.Tests.Support;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Api.Tests;

/// <summary>網站的端點，對假的網站服務：形狀（web/src/api/siteTypes.ts）、請求怎麼交給服務、失敗的對應。</summary>
[TestFixture]
public sealed class SiteEndpointTests
{
    private const string Route = "/v1/sites";

    private static readonly string OwnerJson = $$$"""{"personId":"{{{TestUsers.Owner.PersonId}}}","displayName":"Owner Example"}""";
    private static readonly string MemberJson = $$$"""{"personId":"{{{TestUsers.Member.PersonId}}}","displayName":"Member Example"}""";

    private static readonly string DetailJson =
        $$$"""
        {"number":12,"name":"Example 官網","url":"https://example.com","archivedAt":null,
         "createdAt":"2026-12-07T03:00:00Z","createdBy":{{{OwnerJson}}},"updatedAt":"2026-12-07T04:00:00Z","updatedBy":{{{MemberJson}}},
         "description":"## 主機\n- 位址 example.com","descriptionRevision":3,"descriptionUpdatedAt":"2026-12-07T05:00:00Z","descriptionUpdatedBy":{{{MemberJson}}},
         "projects":[{"key":"WEB","name":"Example 網站","isArchived":false,"canUnlink":true}],
         "items":[{"key":"OPS-7","projectKey":"OPS","title":"換憑證","state":"doing","stateName":"進行中","stateCategory":"in_progress",
                   "assignee":{{{MemberJson}}},"updatedAt":"2026-12-07T06:00:00Z","canUnlink":false}],
         "itemCount":9}
        """;

    private static async Task<(ApiFactory Factory, HttpClient Client)> StartAsync()
    {
        var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        return (factory, await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner));
    }

    [Test]
    public async Task List_ReturnsTheContractShapeWithTheUpdaterNameAndProjects()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.GetAsync(Route);
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        var expected = JsonNode.Parse(
            $$$"""
            [{"number":12,"name":"Example 官網","url":"https://example.com","archivedAt":null,"updatedAt":"2026-12-07T04:00:00Z",
              "updatedBy":{{{MemberJson}}},"projects":[{"key":"WEB","name":"Example 網站","isArchived":false}],"snippet":null}]
            """);
        Assert.That(JsonNode.DeepEquals(data, expected), Is.True, data?.ToJsonString());
    }

    [Test]
    public async Task List_PassesTheQueryToTheService_WithTheDefaultLimit()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var all = await client.GetAsync(Route);
        using var filtered = await client.GetAsync($"{Route}?q=%E5%AE%98&archived=true&limit=5");
        using var zero = await client.GetAsync($"{Route}?archived=0");

        // Assert
        var queries = factory.Modules.Sites.Calls.Select(c => (SiteQuery)c.Arguments[0]).ToArray();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(all.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(filtered.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(queries, Is.EqualTo(new[]
            {
                new SiteQuery(null, false, SiteRules.MaxListLimit),
                new SiteQuery("官", true, 5),
                new SiteQuery(null, false, SiteRules.MaxListLimit),
            }));
            Assert.That(zero.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        }
    }

    [TestCase("archived=yes", "archived")]
    [TestCase("limit=abc", "limit")]
    [TestCase("q=a&q=b", "q")]
    public async Task List_BadParameter_Returns422NamingItWithoutCallingTheService(string query, string path)
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.GetAsync($"{Route}?{query}");

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, "query.invalid");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ApiRequests.Describe(details), Is.EqualTo(new[] { $"query.invalid|{path}" }));
            Assert.That(factory.Modules.Sites.Calls, Is.Empty);
        }
    }

    [Test]
    public async Task List_ServiceRejectsTheCondition_Returns422WithTheServiceDetails()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnList = (_, _) => new Failure(FailureKind.Invalid, KnowledgeErrorCodes.QueryInvalid, "limit 不對")
        {
            Details = [new FailureDetail(KnowledgeErrorCodes.QueryInvalid, "limit", "limit 不對")],
        };

        // Act
        using var response = await client.GetAsync($"{Route}?limit=0");

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, KnowledgeErrorCodes.QueryInvalid);
        Assert.That(ApiRequests.Describe(details), Is.EqualTo(new[] { $"{KnowledgeErrorCodes.QueryInvalid}|limit" }));
    }

    [Test]
    public async Task Get_ReturnsTheFullContractShape()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.GetAsync($"{Route}/12");
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        Assert.That(JsonNode.DeepEquals(data, JsonNode.Parse(DetailJson)), Is.True, data?.ToJsonString());
    }

    [Test]
    public async Task Get_NoDescriptionNoAssignee_WritesNulls()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnGet = (_, number) => SiteSamples.Detail(number) with
        {
            Description = null,
            DescriptionRevision = 0,
            DescriptionUpdatedAt = null,
            DescriptionUpdatedBy = null,
            Items = [SiteSamples.Detail().Items[0] with { AssigneeId = null }],
        };

        // Act
        using var response = await client.GetAsync($"{Route}/12");
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(data?.AsObject().ContainsKey("description"), Is.True);
            Assert.That(data?["description"], Is.Null);
            Assert.That(data?["descriptionUpdatedBy"], Is.Null);
            Assert.That(data?["descriptionRevision"]?.GetValue<long>(), Is.Zero);
            Assert.That(data?["items"]?[0]?.AsObject().ContainsKey("assignee"), Is.True);
            Assert.That(data?["items"]?[0]?["assignee"], Is.Null);
        }
    }

    [TestCase("0")]
    [TestCase("-3")]
    public async Task Get_ZeroOrNegativeNumber_Returns404SiteNotFound(string number)
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnGet = (_, n) => new Failure(FailureKind.NotFound, KnowledgeErrorCodes.SiteNotFound, $"找不到第 {n} 個網站。");

        // Act
        using var response = await client.GetAsync($"{Route}/{number}");

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.NotFound, KnowledgeErrorCodes.SiteNotFound);
    }

    [Test]
    public async Task Create_Returns201WithLocationAndPassesTheRequestToTheService()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.PostAsync(
            Route, ApiRequests.Json(new { name = "新網站", url = "https://example.org", description = "說明" }));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Headers.Location?.ToString(), Is.EqualTo("/v1/sites/13"));
            Assert.That(factory.Modules.Sites.Calls.Single().Arguments[0], Is.EqualTo(new NewSite("新網站", "https://example.org", "說明")));
            Assert.That(data?["number"]?.GetValue<long>(), Is.EqualTo(13));
            Assert.That(data?["name"]?.GetValue<string>(), Is.EqualTo("新網站"));
        }
    }

    [Test]
    public async Task Create_WithoutAName_PassesAnEmptyNameSoTheServiceAnswersNameRequired()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnCreate = (_, _) => new Failure(FailureKind.Invalid, KnowledgeErrorCodes.SiteNameRequired, "名稱不能空白")
        {
            Details = [new FailureDetail(KnowledgeErrorCodes.SiteNameRequired, "name", "名稱不能空白")],
        };

        // Act
        using var response = await client.PostAsync(Route, ApiRequests.Json(new { url = "https://example.org" }));

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, KnowledgeErrorCodes.SiteNameRequired);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(ApiRequests.Describe(details), Is.EqualTo(new[] { $"{KnowledgeErrorCodes.SiteNameRequired}|name" }));
            Assert.That(factory.Modules.Sites.Calls.Single().Arguments[0], Is.EqualTo(new NewSite(string.Empty, "https://example.org", null)));
        }
    }

    [TestCase("""{"name":"x","extra":1}""")]
    [TestCase("""{"name":1}""")]
    public async Task Create_ABodyThatDoesNotFit_Returns400WithoutCallingTheService(string json)
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.PostAsync(Route, ApiRequests.Document(json));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.BadRequest, ApiErrorCodes.BadRequest);
        Assert.That(factory.Modules.Sites.Calls, Is.Empty);
    }

    [TestCase(KnowledgeErrorCodes.SiteNameTaken, FailureKind.Conflict, HttpStatusCode.Conflict)]
    [TestCase(KnowledgeErrorCodes.SiteLimitReached, FailureKind.Conflict, HttpStatusCode.Conflict)]
    [TestCase(KnowledgeErrorCodes.Forbidden, FailureKind.Forbidden, HttpStatusCode.Forbidden)]
    public async Task Create_ServiceFailures_MapToTheirStatus(string code, FailureKind kind, HttpStatusCode status)
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnCreate = (_, _) => new Failure(kind, code, "失敗");

        // Act
        using var response = await client.PostAsync(Route, ApiRequests.Json(new { name = "x" }));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, status, code);
    }

    [Test]
    public async Task Patch_ReadsGivenNullAndMissingFieldsApart()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var nameOnly = await client.PatchAsync($"{Route}/12", ApiRequests.Json(new { name = "新名" }));
        using var clearing = await client.PatchAsync(
            $"{Route}/12", ApiRequests.Document("""{"url":null,"description":null,"expectedDescriptionRevision":3}"""));
        using var empty = await client.PatchAsync($"{Route}/12", ApiRequests.Document("{}"));

        // Assert
        var patches = factory.Modules.Sites.Calls.Select(c => (SitePatch)c.Arguments[1]).ToArray();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(new[] { nameOnly.StatusCode, clearing.StatusCode, empty.StatusCode }, Is.All.EqualTo(HttpStatusCode.OK));
            Assert.That(patches[0].Name, Is.EqualTo(new Optional<string>("新名")));
            Assert.That(patches[0].Url.HasValue, Is.False);
            Assert.That(patches[0].Description.HasValue, Is.False);
            Assert.That(patches[0].ExpectedDescriptionRevision, Is.Null);
            Assert.That(patches[1].Name.HasValue, Is.False);
            Assert.That(patches[1].Url, Is.EqualTo(new Optional<string?>(null)));
            Assert.That(patches[1].Description, Is.EqualTo(new Optional<string?>(null)));
            Assert.That(patches[1].ExpectedDescriptionRevision, Is.EqualTo(3));
            Assert.That(patches[2].Name.HasValue || patches[2].Url.HasValue || patches[2].Description.HasValue, Is.False);
        }
    }

    [Test]
    public async Task Patch_NullName_IsPassedAsNullSoTheServiceAnswersNameRequired()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.PatchAsync($"{Route}/12", ApiRequests.Document("""{"name":null}"""));

        // Assert
        var patch = (SitePatch)factory.Modules.Sites.Calls.Single().Arguments[1];
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(patch.Name.HasValue, Is.True);
            Assert.That(patch.Name.Value, Is.Null);
        }
    }

    [TestCase("""{"number":3}""")]
    [TestCase("""{"archivedAt":null}""")]
    [TestCase("""{"name":["a"]}""")]
    [TestCase("""{"expectedDescriptionRevision":"3"}""")]
    public async Task Patch_UnknownPropertyOrWrongType_Returns400WithoutCallingTheService(string json)
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.PatchAsync($"{Route}/12", ApiRequests.Document(json));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.BadRequest, ApiErrorCodes.BadRequest);
        Assert.That(factory.Modules.Sites.Calls, Is.Empty);
    }

    [Test]
    public async Task Patch_DescriptionConflict_Returns409()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnUpdate = (_, _, _) => new Failure(FailureKind.Conflict, KnowledgeErrorCodes.SiteDescriptionConflict, "別人改過了");

        // Act
        using var response = await client.PatchAsync(
            $"{Route}/12", ApiRequests.Json(new { description = "x", expectedDescriptionRevision = 1 }));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.Conflict, KnowledgeErrorCodes.SiteDescriptionConflict);
    }

    [Test]
    public async Task ArchiveAndUnarchive_CallTheServiceAndReturnTheSite()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var archive = await client.PostAsync($"{Route}/12/archive", null);
        using var unarchive = await client.PostAsync($"{Route}/12/unarchive", null);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(archive.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(unarchive.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(
                factory.Modules.Sites.Calls.Select(c => (c.Name, (long)c.Arguments[0], (bool)c.Arguments[1])),
                Is.EqualTo(new[] { ("SetArchivedAsync", 12L, true), ("SetArchivedAsync", 12L, false) }));
        }
    }

    [Test]
    public async Task Links_PassTheKeysToTheService_AndReturnTheSite()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var linkProject = await client.PostAsync($"{Route}/12/projects", ApiRequests.Json(new { projectKey = "WEB" }));
        using var unlinkProject = await client.DeleteAsync($"{Route}/12/projects/WEB");
        using var linkItem = await client.PostAsync($"{Route}/12/items", ApiRequests.Json(new { itemKey = "OPS-7" }));
        using var unlinkItem = await client.DeleteAsync($"{Route}/12/items/OPS-7");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(
                new[] { linkProject.StatusCode, unlinkProject.StatusCode, linkItem.StatusCode, unlinkItem.StatusCode },
                Is.All.EqualTo(HttpStatusCode.OK));
            Assert.That(
                factory.Modules.Sites.Calls.Select(c => (c.Name, (string)c.Arguments[1])),
                Is.EqualTo(new[]
                {
                    ("LinkProjectAsync", "WEB"), ("UnlinkProjectAsync", "WEB"), ("LinkItemAsync", "OPS-7"), ("UnlinkItemAsync", "OPS-7"),
                }));
            Assert.That(JsonNode.DeepEquals(await ApiRequests.AssertSuccessEnvelopeAsync(linkProject, HttpStatusCode.OK), JsonNode.Parse(DetailJson)), Is.True);
        }
    }

    [TestCase(KnowledgeErrorCodes.ProjectNotFound, FailureKind.Invalid, HttpStatusCode.UnprocessableEntity)]
    [TestCase(KnowledgeErrorCodes.SiteItemNotFound, FailureKind.Invalid, HttpStatusCode.UnprocessableEntity)]
    [TestCase(KnowledgeErrorCodes.SiteArchived, FailureKind.Conflict, HttpStatusCode.Conflict)]
    [TestCase(KnowledgeErrorCodes.SiteLinkLimitReached, FailureKind.Conflict, HttpStatusCode.Conflict)]
    [TestCase(KnowledgeErrorCodes.Forbidden, FailureKind.Forbidden, HttpStatusCode.Forbidden)]
    public async Task Link_ServiceFailures_MapToTheirStatus(string code, FailureKind kind, HttpStatusCode status)
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnLink = (_, _) => new Failure(kind, code, "失敗");

        // Act
        using var response = await client.PostAsync($"{Route}/12/projects", ApiRequests.Json(new { projectKey = "WEB" }));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, status, code);
    }

    [Test]
    public async Task Link_ABodyThatDoesNotFit_Returns400()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var response = await client.PostAsync($"{Route}/12/items", ApiRequests.Json(new { itemKey = "OPS-7", extra = true }));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.BadRequest, ApiErrorCodes.BadRequest);
        Assert.That(factory.Modules.Sites.Calls, Is.Empty);
    }

    [Test]
    public async Task ProjectAndItemSites_ReturnTheRefShape()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;

        // Act
        using var project = await client.GetAsync("/v1/projects/WEB/sites");
        using var item = await client.GetAsync("/v1/items/OPS-7/sites");
        var projectData = await ApiRequests.AssertSuccessEnvelopeAsync(project, HttpStatusCode.OK);
        var itemData = await ApiRequests.AssertSuccessEnvelopeAsync(item, HttpStatusCode.OK);

        // Assert
        var expected = JsonNode.Parse("""[{"number":12,"name":"Example 官網","url":"https://example.com","archivedAt":null}]""");
        using (Assert.EnterMultipleScope())
        {
            Assert.That(JsonNode.DeepEquals(projectData, expected), Is.True, projectData?.ToJsonString());
            Assert.That(JsonNode.DeepEquals(itemData, expected), Is.True, itemData?.ToJsonString());
            Assert.That(
                factory.Modules.Sites.Calls.Select(c => (c.Name, (string)c.Arguments[0])),
                Is.EqualTo(new[] { ("ListForProjectAsync", "WEB"), ("ListForItemAsync", "OPS-7") }));
        }
    }

    [Test]
    public async Task ProjectAndItemSites_NotVisible_Return404WithTheEngineCodes()
    {
        // Arrange
        var (factory, client) = await StartAsync();
        using var _ = factory;
        using var __ = client;
        factory.Modules.Sites.OnListFor = _ => new Failure(FailureKind.NotFound, WorkErrorCodes.ProjectNotFound, "找不到");

        // Act
        using var project = await client.GetAsync("/v1/projects/NOPE/sites");
        factory.Modules.Sites.OnListFor = _ => new Failure(FailureKind.NotFound, WorkErrorCodes.ItemNotFound, "找不到");
        using var item = await client.GetAsync("/v1/items/NOPE-1/sites");

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(project, HttpStatusCode.NotFound, WorkErrorCodes.ProjectNotFound);
        await ApiRequests.AssertFailureEnvelopeAsync(item, HttpStatusCode.NotFound, WorkErrorCodes.ItemNotFound);
    }

    [Test]
    public async Task WithoutASession_EveryEndpointIs401()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = factory.CreateClient();

        // Act
        using var list = await client.GetAsync(Route);
        using var one = await client.GetAsync($"{Route}/12");
        using var projectSites = await client.GetAsync("/v1/projects/WEB/sites");

        // Assert
        Assert.That(
            new[] { list.StatusCode, one.StatusCode, projectSites.StatusCode }, Is.All.EqualTo(HttpStatusCode.Unauthorized));
    }
}
