using System.Net;
using System.Text;
using PmTool.Abstractions;
using PmTool.Api.Tests.Support;
using PmTool.Blueprint;
using PmTool.Blueprint.Model;
using PmTool.Identity;
using PmTool.Work;

namespace PmTool.Api.Tests;

/// <summary>藍圖的匯入與匯出：藍圖檔開專案、開專案前的預覽、匯出、匯進既有專案。權限與驗證由工作引擎判斷，這裡看格式與對應。</summary>
[TestFixture]
public sealed class ProjectBlueprintEndpointTests
{
    private const string File = "apiVersion: blueprint/v0\n";

    private static readonly string[] ReadPermissions = [WorkPermissions.ItemRead, WorkPermissions.BlueprintRead];

    [TestCase("yaml", DocumentFormat.Yaml)]
    [TestCase("json", DocumentFormat.Json)]
    public async Task CreateProject_BlueprintFile_PassesTheTextAndFormatToTheModule(string format, DocumentFormat expected)
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example", blueprint = new { text = File, format }, description = "說明" }));
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);

        // Assert
        var project = factory.Modules.Projects.CreateCalls.Single().Project;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(project.Template, Is.Null);
            Assert.That(project.Blueprint, Is.EqualTo(new BlueprintDocument(File, expected)));
            Assert.That(project.CopyFrom, Is.Null);
            Assert.That(project.Description, Is.EqualTo("說明"));
        }
    }

    [Test]
    public async Task CreateProject_CopyFrom_IsPassedToTheModule()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example", copyFrom = "SRC", includeExamples = true }));
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);

        // Assert
        var project = factory.Modules.Projects.CreateCalls.Single().Project;
        Assert.That((project.Template, project.CopyFrom, project.IncludeExamples), Is.EqualTo(((string?)null, "SRC", true)));
    }

    [Test]
    public async Task CreateProject_NoSourceAtAll_IsLeftToTheModule()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnCreate = (_, _) => new Failure(FailureKind.Invalid, WorkErrorCodes.ProjectSourceRequired, "請選來源。")
        {
            Details = [new FailureDetail(WorkErrorCodes.ProjectSourceRequired, "source", "請選來源。")],
        };
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync("/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example" }));
        var details = await ApiRequests.AssertFailureEnvelopeAsync(
            response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectSourceRequired);

        // Assert
        Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("source"));
    }

    [Test]
    public async Task CreateProject_UnknownBlueprintFormat_Returns422WithoutReachingTheModule()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example", blueprint = new { text = File, format = "toml" } }));
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.QueryInvalid);

        // Assert
        Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("blueprint.format"));
        Assert.That(factory.Modules.Projects.CreateCalls, Is.Empty);
    }

    [Test]
    public async Task CreateProject_BlueprintInvalid_Returns422WithEveryIssue()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnCreate = (_, _) => new Failure(FailureKind.Invalid, WorkErrorCodes.ProjectBlueprintInvalid, "藍圖沒有通過檢查。")
        {
            Details = [new FailureDetail(IssueCodes.DocumentSyntax, "/apiVersion", "不對"), new FailureDetail(IssueCodes.DocumentSyntax, "/kind", "也不對")],
        };
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example", blueprint = new { text = File, format = "yaml" } }));
        var details = await ApiRequests.AssertFailureEnvelopeAsync(
            response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectBlueprintInvalid);

        // Assert
        Assert.That(details.Select(d => d?["path"]?.GetValue<string>()), Is.EqualTo(new[] { "/apiVersion", "/kind" }));
    }

    [Test]
    public async Task CreateProject_BodyOverTheBlueprintLimit_Returns413()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);
        var text = new string('a', ApiLimits.MaxBlueprintFileBodyBytes);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example", blueprint = new { text, format = "yaml" } }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.RequestEntityTooLarge, ApiErrorCodes.PayloadTooLarge);
        Assert.That(factory.Modules.Projects.CreateCalls, Is.Empty);
    }

    [Test]
    public async Task CreateProject_BlueprintFileJustUnderTheOldLimit_IsAcceptedNow()
    {
        // Arrange：一般端點的上限是 512 KiB，藍圖檔的端點放寬到 2 MiB。
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);
        var text = new string('a', 1024 * 1024);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects", ApiRequests.Json(new { key = "WEB", name = "Example", blueprint = new { text, format = "yaml" } }));

        // Assert
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
    }

    [Test]
    public async Task Preview_File_ReturnsTheSameShapeAsATemplate()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnPreviewBlueprint = (_, _, _) => new BlueprintPreview(
            "接案專案",
            "設計、開發、驗收",
            [new TemplateWorkflowPreview("交付流程", ["需求"], ["需求確認", "結案"], ["撤回"])
            {
                StateCategories = [StateCategory.NotStarted, StateCategory.Done],
            }],
            [new TemplateParentPreview("變更單", ["需求"])],
            ["報價金額"]);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects/blueprint-preview", ApiRequests.Json(new { blueprint = new { text = File, format = "json" } }));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        var expected = System.Text.Json.Nodes.JsonNode.Parse(
            """
            {"name":"接案專案","description":"設計、開發、驗收",
             "workflows":[{"name":"交付流程","itemTypes":["需求"],"states":["需求確認","結案"],"stateCategories":["not_started","done"],"canceledStates":["撤回"]}],
             "parents":[{"itemType":"變更單","parents":["需求"]}],"fields":["報價金額"]}
            """);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(System.Text.Json.Nodes.JsonNode.DeepEquals(data, expected), Is.True, data?.ToJsonString());
            var call = factory.Modules.Projects.PreviewBlueprintCalls.Single();
            Assert.That((call.Actor, call.Document, call.CopyFrom), Is.EqualTo((TestUsers.Owner.ToActor(), new BlueprintDocument(File, DocumentFormat.Json), (string?)null)));
        }
    }

    [Test]
    public async Task Preview_CopyFrom_PassesTheKeyAndNoDocument()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync("/v1/projects/blueprint-preview", ApiRequests.Json(new { copyFrom = "SRC" }));
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.OK);

        // Assert
        var call = factory.Modules.Projects.PreviewBlueprintCalls.Single();
        Assert.That((call.Document, call.CopyFrom), Is.EqualTo(((BlueprintDocument?)null, "SRC")));
    }

    [Test]
    public async Task Preview_ModuleFailure_IsMappedWithItsDetails()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnPreviewBlueprint = (_, _, _) => new Failure(FailureKind.Forbidden, WorkErrorCodes.Forbidden, "只有組織管理員可以開新專案。");
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PostAsync("/v1/projects/blueprint-preview", ApiRequests.Json(new { copyFrom = "SRC" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, WorkErrorCodes.Forbidden);
    }

    [Test]
    public async Task Export_DefaultFormat_IsYamlWithTheProjectCommentAndAnAttachmentName()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnGet = (_, key) => new ProjectDetail(TestData.Project(key), TestData.Blueprint(), [], ReadPermissions);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/blueprint/export");
        var text = await response.Content.ReadAsStringAsync();

        // Assert
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK), text);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Content.Headers.ContentType?.ToString(), Is.EqualTo("text/yaml; charset=utf-8"));
            Assert.That(response.Content.Headers.ContentDisposition?.FileName, Is.EqualTo("WEB-blueprint-v1.yaml"));
            Assert.That(response.Content.Headers.ContentDisposition?.DispositionType, Is.EqualTo("attachment"));
            Assert.That(response.Headers.CacheControl?.NoStore, Is.True, "匯出的藍圖不讓快取留著");
            Assert.That(text, Does.StartWith("# project: WEB\nbaseVersion: 1\nblueprint:\n"));
        }
    }

    [Test]
    public async Task Export_Json_IsTheSameDocumentTheCliWrites()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnGet = (_, key) => new ProjectDetail(TestData.Project(key), TestData.Blueprint(), [], ReadPermissions);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);
        var expected = BlueprintExport.Render("WEB", 1, BlueprintSerializer.ToElement(TestData.Blueprint()), DocumentFormat.Json);

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/blueprint/export?format=json");
        var text = Encoding.UTF8.GetString(await response.Content.ReadAsByteArrayAsync());

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Content.Headers.ContentType?.ToString(), Is.EqualTo("application/json; charset=utf-8"));
            Assert.That(response.Content.Headers.ContentDisposition?.FileName, Is.EqualTo("WEB-blueprint-v1.json"));
            Assert.That(text, Is.EqualTo(expected));
        }
    }

    [Test]
    public async Task Export_UnknownFormat_Returns422WithoutReadingTheProject()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/blueprint/export?format=xml");

        // Assert
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.QueryInvalid);
        Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("format"));
        Assert.That(factory.Modules.Projects.GetCalls, Is.Empty);
    }

    [Test]
    public async Task Export_WithoutBlueprintRead_IsForbidden()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnGet = (_, key) => new ProjectDetail(TestData.Project(key), TestData.Blueprint(), [], [WorkPermissions.ItemRead]);
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync("/v1/projects/WEB/blueprint/export");

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.Forbidden, WorkErrorCodes.Forbidden);
    }

    [Test]
    public async Task Export_ProjectYouCannotSee_Returns404()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Projects.OnGet = (_, key) => new Failure(FailureKind.NotFound, WorkErrorCodes.ProjectNotFound, "找不到。");
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.GetAsync("/v1/projects/NOPE/blueprint/export");

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.NotFound, WorkErrorCodes.ProjectNotFound);
    }

    [Test]
    public async Task Import_File_Returns201WithTheChangeSetAndItsLocation()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Changes.OnImport = call => TestData.ChangeSetDetail(TestData.ChangeSet(7, call.Actor.PersonId));
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory, TestUsers.Owner);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects/WEB/changesets/import",
            ApiRequests.Json(new { blueprint = new { text = File, format = "yaml" }, summary = "從舊專案匯入" }));
        var data = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);

        // Assert
        var call = factory.Modules.Changes.ImportCalls.Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Headers.Location?.ToString(), Is.EqualTo("/v1/projects/WEB/changesets/7"));
            Assert.That(data?["changeSet"]?["number"]?.GetValue<long>(), Is.EqualTo(7));
            Assert.That((call.Actor, call.ProjectKey, call.Document, call.Summary), Is.EqualTo(
                (TestUsers.Owner.ToActor(), "WEB", new BlueprintDocument(File, DocumentFormat.Yaml), (string?)"從舊專案匯入")));
            Assert.That(factory.Modules.Changes.ProposeCalls, Is.Empty, "匯入不走一般的送出");
        }
    }

    [Test]
    public async Task Import_WithoutABlueprint_Returns400WithoutReachingTheModule()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PostAsync("/v1/projects/WEB/changesets/import", ApiRequests.Json(new { summary = "沒有檔案" }));

        // Assert
        await ApiRequests.AssertErrorEnvelopeAsync(response, HttpStatusCode.BadRequest, ApiErrorCodes.BadRequest);
        Assert.That(factory.Modules.Changes.TotalCalls, Is.Zero);
    }

    [Test]
    public async Task Import_UnknownFormat_Returns422WithoutReachingTheModule()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects/WEB/changesets/import", ApiRequests.Json(new { blueprint = new { text = File, format = "ini" } }));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.QueryInvalid);
        Assert.That(factory.Modules.Changes.TotalCalls, Is.Zero);
    }

    [Test]
    public async Task Import_ModuleFailure_IsMappedWithItsDetails()
    {
        // Arrange
        using var factory = new ApiFactory(FakeBlueprintValidator.Passing());
        factory.Modules.Changes.OnImport = _ => new Failure(FailureKind.Invalid, WorkErrorCodes.ChangeSetInvalid, "沒有通過檢查。")
        {
            Details = [new FailureDetail(IssueCodes.DocumentSyntax, "/blueprint/kind", "不對")],
        };
        using var client = await ProjectEndpointTests.SignedInClientAsync(factory);

        // Act
        using var response = await client.PostAsync(
            "/v1/projects/WEB/changesets/import", ApiRequests.Json(new { blueprint = new { text = File, format = "yaml" } }));
        var details = await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ChangeSetInvalid);

        // Assert
        Assert.That(details[0]?["path"]?.GetValue<string>(), Is.EqualTo("/blueprint/kind"));
    }
}
