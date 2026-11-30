using PmTool.Cli;

namespace PmTool.Api.Tests.RealStack;

/// <summary>
/// CLI 新增專案與匯入藍圖的主線：用 kumi blueprint export 匯出的檔開新專案、複製既有專案、
/// 把藍圖檔匯進別的專案。API、權杖、資料庫都是真的。
/// </summary>
[TestFixture]
public sealed class CliProjectCreateFlowTests : RealStackTestBase
{
    [Test]
    public async Task Create_WithTheExportedBlueprintFile_OpensAProjectWithTheSameWorkflow()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "SRC", "agency_project");
        using var cli = await CliSession.CreateAsync(Factory, owner, CliSession.AllScopes);
        var file = cli.PathOf("src.yaml");
        await cli.RunAsync("blueprint", "export", "-p", "SRC", "-o", file);

        // Act
        var create = await cli.RunAsync("project", "create", "NEWB", "--name", "範例新專案", "--blueprint", file);
        var created = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/NEWB");
        var source = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/SRC");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(create.ExitCode, Is.EqualTo(ExitCodes.Success), create.Error);
            Assert.That(create.Out, Does.Contain("已建立專案 NEWB（範例新專案）"));
            Assert.That(created["project"]!["name"]!.GetValue<string>(), Is.EqualTo("範例新專案"));
            Assert.That(created["project"]!["blueprintVersion"]!.GetValue<long>(), Is.EqualTo(1));
            Assert.That(ChangeSetSteps.StateKeysOf(created["blueprint"], "delivery"), Is.EqualTo(ChangeSetSteps.StateKeysOf(source["blueprint"], "delivery")));
        }
    }

    [Test]
    public async Task Create_From_CopiesTheSourceBlueprint()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "ORIG", "agency_project");
        using var cli = await CliSession.CreateAsync(Factory, owner, CliSession.AllScopes);

        // Act
        var create = await cli.RunAsync("project", "create", "COPY", "--name", "範例副本", "--from", "ORIG");
        var copy = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/COPY");
        var original = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/ORIG");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(create.ExitCode, Is.EqualTo(ExitCodes.Success), create.Error);
            Assert.That(ChangeSetSteps.StateKeysOf(copy["blueprint"], "delivery"), Is.EqualTo(ChangeSetSteps.StateKeysOf(original["blueprint"], "delivery")));
        }
    }

    [Test]
    public async Task Create_WithoutASource_UsesTheBlankTemplateAndTemplatesListsIt()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        using var cli = await CliSession.CreateAsync(Factory, owner, CliSession.AllScopes);

        // Act
        var templates = await cli.RunAsync("project", "templates");
        var create = await cli.RunAsync("project", "create", "EMPTY", "--name", "範例空白專案");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(templates.ExitCode, Is.EqualTo(ExitCodes.Success), templates.Error);
            Assert.That(templates.Out, Does.Contain("blank"));
            Assert.That(create.ExitCode, Is.EqualTo(ExitCodes.Success), create.Error);
        }
    }

    [Test]
    public async Task Create_WithAnInvalidBlueprintFile_ExitsWithTwoAndCreatesNothing()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        using var cli = await CliSession.CreateAsync(Factory, owner, CliSession.AllScopes);
        var file = cli.PathOf("bad.yaml");
        await File.WriteAllTextAsync(file, "apiVersion: blueprint/v0\nname: 沒有其他內容\n");

        // Act
        var create = await cli.RunAsync("project", "create", "BAD", "--name", "範例", "--blueprint", file);
        var projects = await RealStackSteps.GetAsync(owner.Client, "/v1/projects");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(create.ExitCode, Is.EqualTo(ExitCodes.Invalid), create.Error);
            Assert.That(create.Error, Does.Contain("/"));
            Assert.That(projects.AsArray().Select(project => project!["key"]!.GetValue<string>()), Does.Not.Contain("BAD"));
        }
    }

    [Test]
    public async Task Import_IntoAnotherProject_ProposesAChangeSetThatMakesItLookLikeTheFile()
    {
        // Arrange
        using var owner = await SignInAsOwnerAsync();
        await RealStackSteps.CreateProjectAsync(owner.Client, "DONOR", "agency_project");
        using var cli = await CliSession.CreateAsync(Factory, owner, CliSession.AllScopes);
        var file = cli.PathOf("donor.yaml");
        await cli.RunAsync("blueprint", "export", "-p", "DONOR", "-o", file);
        await cli.RunAsync("project", "create", "TARGET", "--name", "範例目標");

        // Act
        var import = await cli.RunAsync("blueprint", "import", "-f", file, "--project", "TARGET", "--summary", "對齊 DONOR");
        var applyIt = await cli.RunAsync("changeset", "apply", "1", "--project", "TARGET");
        var target = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/TARGET");
        var donor = await RealStackSteps.GetAsync(owner.Client, "/v1/projects/DONOR");

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(import.ExitCode, Is.EqualTo(ExitCodes.Success), import.Error);
            Assert.That(import.Out, Does.Contain("已送出 #1：以第 1 版為基準"));
            Assert.That(applyIt.ExitCode, Is.EqualTo(ExitCodes.Success), applyIt.Error);
            Assert.That(target["project"]!["name"]!.GetValue<string>(), Is.EqualTo("範例目標"), "匯入只換結構，名稱保留");
            Assert.That(ChangeSetSteps.StateKeysOf(target["blueprint"], "delivery"), Is.EqualTo(ChangeSetSteps.StateKeysOf(donor["blueprint"], "delivery")));
        }
    }
}
