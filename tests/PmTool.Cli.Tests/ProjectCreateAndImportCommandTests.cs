using System.Net;

namespace PmTool.Cli.Tests;

/// <summary>kumi project templates／create 與 kumi blueprint import：送什麼、印什麼、失敗時的結束代碼。回應的形狀照真的 API（ProjectData、TemplateData、ChangeSetDetailData）。</summary>
[TestFixture]
public sealed class ProjectCreateAndImportCommandTests
{
    private const string Templates = "/v1/templates";
    private const string Projects = "/v1/projects";
    private const string Import = "/v1/projects/WEB/changesets/import";
    private const string ProjectId = "5b0d6a8e-0000-4000-8000-000000000001";
    private const string PersonId = "5b0d6a8e-0000-4000-8000-000000000002";

    private CliHarness _cli = null!;

    [SetUp]
    public void CreateHarness() => _cli = new CliHarness().LoggedInByEnvironment();

    [TearDown]
    public void DisposeHarness() => _cli.Dispose();

    private static object Template(string key, string name, int exampleCount) => new
    {
        key,
        name,
        description = (string?)null,
        workflows = Array.Empty<object>(),
        parents = Array.Empty<object>(),
        fields = Array.Empty<string>(),
        exampleCount,
    };

    private static object CreatedProject(string key = "WEB", string name = "官網改版") => new
    {
        id = ProjectId,
        key,
        name,
        blueprintVersion = 1,
        myRole = "admin",
        createdAt = "2026-11-30T08:00:00+00:00",
        archivedAt = (string?)null,
    };

    private static object ImportDetail(long number, int baseVersion, object[] changes, object[] impacts) => new
    {
        changeSet = new
        {
            number,
            status = "pending",
            baseVersion,
            appliedVersion = (long?)null,
            summary = (string?)null,
            proposedBy = new { personId = PersonId, displayName = "範例使用者" },
            proposedAt = "2026-11-30T08:00:00+00:00",
            decidedBy = (object?)null,
            decidedAt = (string?)null,
            origin = "person",
        },
        blueprint = new { },
        baseBlueprint = new { },
        changes,
        impacts,
        blockers = Array.Empty<object>(),
        canApply = true,
    };

    private static object Change() =>
        new { kind = "added", resource = "state", key = "review", parentKey = "main", changedProperties = Array.Empty<string>() };

    private string WriteFile(string name, string text)
    {
        var path = _cli.PathOf(name);
        File.WriteAllText(path, text);
        return path;
    }

    // ---- templates ----

    [Test]
    public async Task Templates_PrintsKeyNameAndExampleCountWithDashForNone()
    {
        // Arrange
        _cli.Server.On("GET", Templates, new[] { Template("blank", "空白專案", 0), Template("simple_tasks", "簡單任務", 5) });

        // Act
        var result = await _cli.RunAsync("project", "templates");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("代號").And.Contain("範例"));
            Assert.That(result.Out, Does.Match(@"blank\s+空白專案\s+-"));
            Assert.That(result.Out, Does.Match(@"simple_tasks\s+簡單任務\s+5"));
        }
    }

    [Test]
    public async Task Templates_Json_PrintsTheServersArray()
    {
        // Arrange
        _cli.Server.On("GET", Templates, new[] { Template("blank", "空白專案", 0) });

        // Act
        var result = await _cli.RunAsync("project", "templates", "--json");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("\"exampleCount\"").And.Contain("\"blank\""));
        }
    }

    // ---- create ----

    [Test]
    public async Task Create_WithoutASource_UsesTheBlankTemplate()
    {
        // Arrange
        _cli.Server.On("POST", Projects, CreatedProject(), HttpStatusCode.Created);

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版");

        // Assert
        var body = _cli.Server.To("POST", Projects).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["key"]!.GetValue<string>(), Is.EqualTo("WEB"));
            Assert.That(body["name"]!.GetValue<string>(), Is.EqualTo("官網改版"));
            Assert.That(body["template"]!.GetValue<string>(), Is.EqualTo("blank"));
            Assert.That(body["blueprint"], Is.Null);
            Assert.That(body["copyFrom"], Is.Null);
            Assert.That(result.Out.Trim(), Is.EqualTo("已建立專案 WEB（官網改版）。"));
        }
    }

    [Test]
    public async Task Create_TemplateWithExamplesAndDescriptionFile_SendsThemAll()
    {
        // Arrange
        _cli.Server.On("POST", Projects, CreatedProject(), HttpStatusCode.Created);
        var description = WriteFile("description.md", "# 網址\nhttps://web.example.com\n");

        // Act
        var result = await _cli.RunAsync(
            "project", "create", "WEB", "--name", "官網改版", "--template", "simple_tasks", "--examples", "--description-file", description);

        // Assert
        var body = _cli.Server.To("POST", Projects).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["template"]!.GetValue<string>(), Is.EqualTo("simple_tasks"));
            Assert.That(body["includeExamples"]!.GetValue<bool>(), Is.True);
            Assert.That(body["description"]!.GetValue<string>(), Is.EqualTo("# 網址\nhttps://web.example.com\n"));
        }
    }

    [TestCase("agy.yaml", "apiVersion: blueprint/v0\n", "yaml")]
    [TestCase("agy.json", "{\"apiVersion\":\"blueprint/v0\"}", "json")]
    [TestCase("agy.blueprint", "{\"apiVersion\":\"blueprint/v0\"}", "json")]
    [TestCase("agy.blueprint", "# project: AGY\nbaseVersion: 1\n", "yaml")]
    public async Task Create_BlueprintFile_SendsTheTextAndTheFormatFromExtensionOrContent(string fileName, string text, string format)
    {
        // Arrange
        _cli.Server.On("POST", Projects, CreatedProject(), HttpStatusCode.Created);
        var path = WriteFile(fileName, text);

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--blueprint", path);

        // Assert
        var body = _cli.Server.To("POST", Projects).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["blueprint"]!["text"]!.GetValue<string>(), Is.EqualTo(text));
            Assert.That(body["blueprint"]!["format"]!.GetValue<string>(), Is.EqualTo(format));
            Assert.That(body["template"], Is.Null, "給了藍圖檔就不送模板，伺服器才不會當成兩個來源");
        }
    }

    [Test]
    public async Task Create_BlueprintFromStandardInput_ReadsStdin()
    {
        // Arrange
        _cli.Server.On("POST", Projects, CreatedProject(), HttpStatusCode.Created);
        _cli.StandardInput = "{\"apiVersion\":\"blueprint/v0\"}";

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--blueprint", "-");

        // Assert
        var body = _cli.Server.To("POST", Projects).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["blueprint"]!["text"]!.GetValue<string>(), Is.EqualTo("{\"apiVersion\":\"blueprint/v0\"}"));
            Assert.That(body["blueprint"]!["format"]!.GetValue<string>(), Is.EqualTo("json"));
        }
    }

    [Test]
    public async Task Create_From_SendsCopyFrom()
    {
        // Arrange
        _cli.Server.On("POST", Projects, CreatedProject("WEB2", "二期"), HttpStatusCode.Created);

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB2", "--name", "二期", "--from", "WEB");

        // Assert
        var body = _cli.Server.To("POST", Projects).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["copyFrom"]!.GetValue<string>(), Is.EqualTo("WEB"));
            Assert.That(body["template"], Is.Null);
        }
    }

    [Test]
    public async Task Create_Json_PrintsTheServersProject()
    {
        // Arrange
        _cli.Server.On("POST", Projects, CreatedProject(), HttpStatusCode.Created);

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--json");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("\"blueprintVersion\": 1").And.Contain(ProjectId));
            Assert.That(result.Out, Does.Not.Contain("已建立"));
        }
    }

    [TestCase("--template", "blank", "--from", "WEB")]
    [TestCase("--template", "blank", "--blueprint", "x.yaml")]
    [TestCase("--blueprint", "x.yaml", "--from", "WEB")]
    public async Task Create_TwoSources_ExitsWithUsageErrorAndSendsNothing(string firstOption, string firstValue, string secondOption, string secondValue)
    {
        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", firstOption, firstValue, secondOption, secondValue);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("只能給一個"));
            Assert.That(_cli.Server.Requests, Is.Empty);
        }
    }

    [TestCase("--from", "WEB")]
    [TestCase("--blueprint", "x.yaml")]
    public async Task Create_ExamplesWithAnotherSource_ExitsWithUsageErrorAndSendsNothing(string option, string value)
    {
        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", option, value, "--examples");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("--examples"));
            Assert.That(_cli.Server.Requests, Is.Empty);
        }
    }

    [Test]
    public async Task Create_BlueprintAndDescriptionBothFromStandardInput_ExitsWithUsageErrorAndSendsNothing()
    {
        // Arrange：標準輸入只能讀一次，後讀的會拿到空字串，說明就被靜靜存成空的。
        _cli.StandardInput = "{\"apiVersion\":\"blueprint/v0\"}";

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--blueprint", "-", "--description-file", "-");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("--blueprint").And.Contain("--description-file").And.Contain("標準輸入"));
            Assert.That(_cli.Server.Requests, Is.Empty);
        }
    }

    [Test]
    public async Task Create_MissingOrBlankName_ExitsWithUsageErrorAndSendsNothing()
    {
        // Act
        var missing = await _cli.RunAsync("project", "create", "WEB");
        var blank = await _cli.RunAsync("project", "create", "WEB", "--name", "  ");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(missing.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(blank.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(_cli.Server.Requests, Is.Empty);
        }
    }

    [Test]
    public async Task Create_BlueprintFileMissing_ExitsWithErrorAndSendsNothing()
    {
        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--blueprint", _cli.PathOf("nope.yaml"));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Error));
            Assert.That(result.Error, Does.Contain("讀不到檔案"));
            Assert.That(_cli.Server.Requests, Is.Empty);
        }
    }

    [Test]
    public async Task Create_InvalidBlueprint_PrintsEveryIssueWithItsPathAndExitsWithTwo()
    {
        // Arrange
        _cli.Server.OnError(
            "POST", Projects, HttpStatusCode.UnprocessableEntity, "project.blueprint_invalid", "藍圖檔有問題。",
            ("/blueprint/workflows/0/states", "至少要有一個狀態。"), ("/blueprint/itemTypes/0/workflow", "找不到這個流程。"));
        var path = WriteFile("bad.yaml", "apiVersion: blueprint/v0\n");

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--blueprint", path);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("藍圖檔有問題。"));
            Assert.That(result.Error, Does.Contain("/blueprint/workflows/0/states：至少要有一個狀態。"));
            Assert.That(result.Error, Does.Contain("/blueprint/itemTypes/0/workflow：找不到這個流程。"));
        }
    }

    [Test]
    public async Task Create_CopySourceNotFound_ExitsWithTwoAndPrintsTheServersMessage()
    {
        // Arrange
        _cli.Server.OnError(
            "POST", Projects, HttpStatusCode.UnprocessableEntity, "project.copy_source_not_found", "找不到要複製的專案。", ("copyFrom", "找不到要複製的專案。"));

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版", "--from", "NOPE");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("找不到要複製的專案。"));
        }
    }

    [Test]
    public async Task Create_NotAnOrganizationAdmin_ExitsWithOneAndPrintsTheServersMessage()
    {
        // Arrange
        _cli.Server.OnError("POST", Projects, HttpStatusCode.Forbidden, "work.forbidden", "只有組織管理員能新增專案。");

        // Act
        var result = await _cli.RunAsync("project", "create", "WEB", "--name", "官網改版");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Error));
            Assert.That(result.Error, Does.Contain("只有組織管理員能新增專案。"));
        }
    }

    // ---- blueprint import ----

    [Test]
    public async Task Import_SendsTheTextAndFormatAndPrintsTheNumbersAndNextSteps()
    {
        // Arrange
        var impact = new { kind = "state_move", affected = 3, blocksApply = false, workflow = "main", from = "review", to = "done" };
        _cli.Server.On("POST", Import, ImportDetail(4, 5, [Change(), Change()], [impact]), HttpStatusCode.Created);
        var path = WriteFile("other.yaml", "# project: OTHER\nbaseVersion: 9\nblueprint: {}\n");

        // Act
        var result = await _cli.RunAsync("blueprint", "import", "-f", path, "--project", "WEB", "--summary", "對齊 OTHER");

        // Assert
        var body = _cli.Server.To("POST", Import).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["blueprint"]!["text"]!.GetValue<string>(), Is.EqualTo("# project: OTHER\nbaseVersion: 9\nblueprint: {}\n"));
            Assert.That(body["blueprint"]!["format"]!.GetValue<string>(), Is.EqualTo("yaml"));
            Assert.That(body["summary"]!.GetValue<string>(), Is.EqualTo("對齊 OTHER"));
            Assert.That(result.Out, Does.Contain("已送出 #4：以第 5 版為基準，2 項修改、影響 3 個項目。"));
            Assert.That(result.Out, Does.Contain("kumi changeset show 4 --project WEB").And.Contain("kumi changeset apply 4 --project WEB"));
        }
    }

    [Test]
    public async Task Import_WithoutProject_ExitsWithUsageErrorEvenWhenTheFileNamesOne()
    {
        // Arrange
        var path = WriteFile("other.yaml", "# project: OTHER\nbaseVersion: 9\nblueprint: {}\n");

        // Act
        var result = await _cli.RunAsync("blueprint", "import", "-f", path);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("--project"));
            Assert.That(_cli.Server.Requests, Is.Empty, "不能拿檔案第一行的 # project: 當成要匯進去的專案");
        }
    }

    [Test]
    public async Task Import_JsonFileFromStandardInput_IsSentAsJson()
    {
        // Arrange
        _cli.Server.On("POST", Import, ImportDetail(1, 1, [Change()], []), HttpStatusCode.Created);
        _cli.StandardInput = "{\"apiVersion\":\"blueprint/v0\"}";

        // Act
        var result = await _cli.RunAsync("blueprint", "import", "-f", "-", "-p", "WEB");

        // Assert
        var body = _cli.Server.To("POST", Import).Single().Json!;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(body["blueprint"]!["format"]!.GetValue<string>(), Is.EqualTo("json"));
            Assert.That(body["summary"], Is.Null);
        }
    }

    [Test]
    public async Task Import_NothingChanged_SaysTheBlueprintIsTheSame()
    {
        // Arrange
        _cli.Server.On("POST", Import, ImportDetail(2, 3, [], []), HttpStatusCode.Created);
        var path = WriteFile("same.yaml", "apiVersion: blueprint/v0\n");

        // Act
        var result = await _cli.RunAsync("blueprint", "import", "-f", path, "-p", "WEB");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("和目前的藍圖相同"));
        }
    }

    [Test]
    public async Task Import_Json_PrintsTheServersChangeSetDetail()
    {
        // Arrange
        _cli.Server.On("POST", Import, ImportDetail(7, 2, [Change()], []), HttpStatusCode.Created);
        var path = WriteFile("a.yaml", "apiVersion: blueprint/v0\n");

        // Act
        var result = await _cli.RunAsync("blueprint", "import", "-f", path, "-p", "WEB", "--json");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Success), result.Error);
            Assert.That(result.Out, Does.Contain("\"number\": 7").And.Contain("\"canApply\": true"));
            Assert.That(result.Out, Does.Not.Contain("已送出"));
        }
    }

    [Test]
    public async Task Import_InvalidFile_PrintsEveryIssueAndExitsWithTwo()
    {
        // Arrange
        _cli.OnImportError("/blueprint/fields/0/type", "不認得這個欄位型別。");
        var path = WriteFile("bad.yaml", "apiVersion: blueprint/v0\n");

        // Act
        var result = await _cli.RunAsync("blueprint", "import", "-f", path, "-p", "WEB");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.ExitCode, Is.EqualTo(ExitCodes.Invalid));
            Assert.That(result.Error, Does.Contain("/blueprint/fields/0/type：不認得這個欄位型別。"));
        }
    }
}

internal static class ImportFakeExtensions
{
    public static void OnImportError(this CliHarness cli, string path, string message) =>
        cli.Server.OnError(
            "POST", "/v1/projects/WEB/changesets/import", HttpStatusCode.UnprocessableEntity, "blueprint.invalid", "藍圖檔有問題。", (path, message));
}
