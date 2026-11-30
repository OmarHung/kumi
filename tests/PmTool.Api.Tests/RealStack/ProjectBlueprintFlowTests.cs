using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using PmTool.Api.Tests.Support;
using PmTool.Work;

namespace PmTool.Api.Tests.RealStack;

/// <summary>
/// 藍圖的匯入與匯出（HTTP 這一層）：匯出的檔開新專案、複製專案、匯進另一個專案；
/// API、權杖、資料庫都是真的，檔案由伺服器自己匯出，確認「匯出的檔」與「讀的檔」是同一種。
/// </summary>
[TestFixture]
public sealed class ProjectBlueprintFlowTests : RealStackTestBase
{
    private static readonly string[] StructureKeys = ["fields", "workflows", "itemTypes", "views", "roles", "automations", "bindings"];

    private static async Task<string> ExportAsync(HttpClient client, string projectKey, string format)
    {
        using var response = await client.GetAsync($"/v1/projects/{projectKey}/blueprint/export?format={format}");
        Assert.That(response.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        return await response.Content.ReadAsStringAsync();
    }

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, object body) =>
        client.PostAsync("/v1/projects", ApiRequests.Json(body));

    // 結構（不含 metadata）一樣：開專案與匯入只換結構，metadata 是各專案自己的。
    private static void AssertSameStructure(JsonNode? expected, JsonNode? actual)
    {
        foreach (var key in StructureKeys)
        {
            Assert.That(
                JsonNode.DeepEquals(expected?["blueprint"]?[key], actual?["blueprint"]?[key]), Is.True,
                $"{key} 不一樣：{expected?["blueprint"]?[key]?.ToJsonString()} vs {actual?["blueprint"]?[key]?.ToJsonString()}");
        }
    }

    [TestCase("yaml")]
    [TestCase("json")]
    public async Task Create_FromTheExportedFile_OpensAProjectWithTheSameStructure(string format)
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        var key = format == "yaml" ? "YSRC" : "JSRC";
        var target = format == "yaml" ? "YFILE" : "JFILE";
        await RealStackSteps.CreateProjectAsync(owner.Client, key, "agency_project");
        var file = await ExportAsync(owner.Client, key, format);

        // Act
        using var response = await CreateAsync(owner.Client, new { key = target, name = "從檔案開的", blueprint = new { text = file, format } });
        var created = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
        var source = await RealStackSteps.GetAsync(owner.Client, $"/v1/projects/{key}");
        var detail = await RealStackSteps.GetAsync(owner.Client, $"/v1/projects/{target}");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(created?["blueprintVersion"]?.GetValue<long>(), Is.EqualTo(1));
            Assert.That(detail["blueprint"]?["metadata"]?["key"]?.GetValue<string>(), Is.EqualTo(target.ToLowerInvariant()));
            Assert.That(detail["blueprint"]?["metadata"]?["name"]?.GetValue<string>(), Is.EqualTo("從檔案開的"));
        }

        AssertSameStructure(source, detail);
    }

    [Test]
    public async Task Create_FromAFileThatStartsWithAByteOrderMark_Works()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "BOMS", "simple_tasks");
        var file = "﻿" + await ExportAsync(owner.Client, "BOMS", "yaml");

        // Act
        using var response = await CreateAsync(owner.Client, new { key = "BOMT", name = "記事本存的", blueprint = new { text = file, format = "yaml" } });

        // Assert
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
    }

    [Test]
    public async Task Create_CopyFrom_CopiesTheStructureOnly()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "ORIG", "agency_project");
        await RealStackSteps.CreateItemAsync(owner.Client, "ORIG", new { type = "requirement", title = "來源的需求" });

        // Act
        using var response = await CreateAsync(owner.Client, new { key = "COPY", name = "副本", copyFrom = "ORIG" });
        await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
        var original = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/ORIG");
        var copy = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/COPY");
        var items = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/COPY/items");

        // Assert
        AssertSameStructure(original, copy);
        Assert.That(items["items"]?.AsArray(), Is.Empty, "只複製結構，不帶項目");
    }

    [Test]
    public async Task Create_SourceProblems_Return422AtSource()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();

        // Act
        using var none = await CreateAsync(owner.Client, new { key = "NOSRC", name = "沒有來源" });
        using var both = await CreateAsync(owner.Client, new { key = "BOTH", name = "兩個來源", template = "blank", copyFrom = "ORIG" });

        // Assert
        var noneDetails = await ApiRequests.AssertFailureEnvelopeAsync(none, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectSourceRequired);
        var bothDetails = await ApiRequests.AssertFailureEnvelopeAsync(both, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectSourceConflict);
        Assert.That(new[] { noneDetails[0]?["path"]?.GetValue<string>(), bothDetails[0]?["path"]?.GetValue<string>() }, Is.EqualTo(new[] { "source", "source" }));
    }

    [Test]
    public async Task Create_BrokenFile_Returns422WithEveryIssueAndCreatesNothing()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();

        // Act
        using var response = await CreateAsync(owner.Client, new { key = "BAD", name = "壞檔", blueprint = new { text = "apiVersion: nope\nkind: nope\n", format = "yaml" } });
        var details = await ApiRequests.AssertFailureEnvelopeAsync(
            response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectBlueprintInvalid);
        var status = await RealStackSteps.StatusOfAsync(owner.Client, "/v1/projects/BAD");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(details, Is.Not.Empty);
            Assert.That(details.Select(d => d?["path"]?.GetValue<string>()), Does.Contain("/apiVersion"));
            Assert.That(status, Is.EqualTo(HttpStatusCode.NotFound));
        }
    }

    [Test]
    public async Task Preview_FileAndCopy_ReturnTheSameStructureAsTheProject()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "PRVS", "agency_project");
        var file = await ExportAsync(owner.Client, "PRVS", "yaml");

        // Act
        using var fromFile = await owner.Client.PostAsync(
            "/v1/projects/blueprint-preview", ApiRequests.Json(new { blueprint = new { text = file, format = "yaml" } }));
        using var fromCopy = await owner.Client.PostAsync("/v1/projects/blueprint-preview", ApiRequests.Json(new { copyFrom = "PRVS" }));
        using var broken = await owner.Client.PostAsync(
            "/v1/projects/blueprint-preview", ApiRequests.Json(new { blueprint = new { text = "x: 1", format = "yaml" } }));
        var filePreview = await ApiRequests.AssertSuccessEnvelopeAsync(fromFile, HttpStatusCode.OK);
        var copyPreview = await ApiRequests.AssertSuccessEnvelopeAsync(fromCopy, HttpStatusCode.OK);
        var templates = await RealStackSteps.GetAsync(owner.Client, "/v1/templates");
        var template = templates.AsArray().Single(t => t?["key"]?.GetValue<string>() == "agency_project");
        var projects = await RealStackSteps.GetAsync(owner.Client, "/v1/projects");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(JsonNode.DeepEquals(filePreview, copyPreview), Is.True);
            Assert.That(JsonNode.DeepEquals(filePreview?["workflows"], template?["workflows"]), Is.True, "和模板的預覽同形同內容");
            Assert.That(JsonNode.DeepEquals(filePreview?["parents"], template?["parents"]), Is.True);
            Assert.That(JsonNode.DeepEquals(filePreview?["fields"], template?["fields"]), Is.True);
            Assert.That(RealStackSteps.KeysOf(projects), Does.Not.Contain("NOPE"), "預覽不建立專案");
        }

        await ApiRequests.AssertFailureEnvelopeAsync(broken, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ProjectBlueprintInvalid);
    }

    [Test]
    public async Task Export_ThenImportIntoAnotherProject_MakesBothProjectsTheSameAfterApplying()
    {
        // Arrange：目標專案先改過一版，匯入要把它變回來源的樣子。
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "XSRC", "agency_project");
        await RealStackSteps.CreateProjectAsync(owner.Client, "XTGT", "agency_project");
        var edited = await ChangeSetSteps.BlueprintOfAsync(owner.Client, "XTGT");
        edited["workflows"]![0]!["name"] = "改過的流程名稱";
        await ChangeSetSteps.ProposedAsync(owner.Client, "XTGT", ChangeSetSteps.Json(1, "改流程名稱", edited));
        await ChangeSetSteps.AppliedAsync(owner.Client, "XTGT", 1);
        var file = await ExportAsync(owner.Client, "XSRC", "yaml");

        // Act
        using var response = await owner.Client.PostAsync(
            "/v1/projects/XTGT/changesets/import",
            ApiRequests.Json(new { blueprint = new { text = file, format = "yaml" }, summary = "對齊來源專案" }));
        var proposed = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
        var number = ChangeSetSteps.NumberOf(proposed);
        var beforeApply = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/XTGT");
        await ChangeSetSteps.AppliedAsync(owner.Client, "XTGT", number);
        var source = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/XSRC");
        var target = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/XTGT");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(response.Headers.Location?.ToString(), Is.EqualTo(ChangeSetSteps.RouteOf("XTGT", number)));
            Assert.That(proposed?["changeSet"]?["summary"]?.GetValue<string>(), Is.EqualTo("對齊來源專案"));
            Assert.That(proposed?["changeSet"]?["baseVersion"]?.GetValue<long>(), Is.EqualTo(2), "基準是目標專案目前的版本");
            Assert.That(beforeApply["blueprint"]?["workflows"]?[0]?["name"]?.GetValue<string>(), Is.EqualTo("改過的流程名稱"), "核准之前不會動");
            Assert.That(target["project"]?["blueprintVersion"]?.GetValue<long>(), Is.EqualTo(3));
            Assert.That(target["blueprint"]?["metadata"]?["key"]?.GetValue<string>(), Is.EqualTo("xtgt"), "metadata 保留目標專案的");
        }

        AssertSameStructure(source, target);
    }

    [Test]
    public async Task Import_BrokenFile_Returns422WithChangeSetInvalid()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "IMPB", "simple_tasks");

        // Act
        using var response = await owner.Client.PostAsync(
            "/v1/projects/IMPB/changesets/import", ApiRequests.Json(new { blueprint = new { text = "nope: true", format = "yaml" } }));

        // Assert
        await ApiRequests.AssertFailureEnvelopeAsync(response, HttpStatusCode.UnprocessableEntity, WorkErrorCodes.ChangeSetInvalid);
    }

    [Test]
    public async Task Token_WithBlueprintWrite_CanCreateProjectsButAReadOnlyOneCannot()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "TKSRC", "simple_tasks");
        var writer = await CreateTokenAsync(owner.Client, "blueprint:write");
        var reader = await CreateTokenAsync(owner.Client, "blueprint:read");
        using var raw = Factory.CreateClient();

        // Act
        using var created = await raw.SendAsync(Bearer(HttpMethod.Post, "/v1/projects", writer, new { key = "TKNEW", name = "權杖開的", copyFrom = "TKSRC" }));
        using var refused = await raw.SendAsync(Bearer(HttpMethod.Post, "/v1/projects", reader, new { key = "TKNO", name = "唯讀權杖", copyFrom = "TKSRC" }));
        using var exported = await raw.SendAsync(Bearer(HttpMethod.Get, "/v1/projects/TKSRC/blueprint/export", reader, null));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(created.StatusCode, Is.EqualTo(HttpStatusCode.Created), await created.Content.ReadAsStringAsync());
            Assert.That(refused.StatusCode, Is.EqualTo(HttpStatusCode.Forbidden));
            Assert.That(exported.StatusCode, Is.EqualTo(HttpStatusCode.OK));
            Assert.That(await exported.Content.ReadAsStringAsync(), Does.StartWith("# project: TKSRC\n"));
        }
    }

    private static HttpRequestMessage Bearer(HttpMethod method, string route, string secret, object? body)
    {
        var request = AccessTokenAuthenticationTests.Bearer(method, route, secret);
        if (body is not null)
        {
            request.Content = new StringContent(System.Text.Json.JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
        }

        return request;
    }

    private static async Task<string> CreateTokenAsync(HttpClient client, string scope)
    {
        using var response = await client.PostAsync(
            "/v1/account/tokens", ApiRequests.Json(new { name = "blueprint", scopes = new[] { scope }, expiresInDays = 30 }));
        var created = await ApiRequests.AssertSuccessEnvelopeAsync(response, HttpStatusCode.Created);
        return created!["secret"]!.GetValue<string>();
    }
}
