using System.Text.Json;
using PmTool.Abstractions;
using PmTool.Blueprint;
using PmTool.Blueprint.Model;

namespace PmTool.Work.Tests.Projects;

/// <summary>新專案的藍圖來源：模板、藍圖檔、複製既有的專案三選一。</summary>
[TestFixture]
public sealed class ProjectBlueprintSourceTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private async Task<Result<ProjectSummary>> CreateAsync(Scenario scenario, NewProject project)
    {
        var result = await _host.Projects.CreateAsync(scenario.Admin, project, CancellationToken.None);
        return result;
    }

    private static NewProject FromFile(string key, BlueprintDocument document) => new(key, "從檔案開的專案", null) { Blueprint = document };

    [Test]
    public async Task CreateAsync_FromBareBlueprintFile_ReplacesKeyAndNameAndKeepsDescriptionAndBasedOn()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC", Scenario.AgencyProject);
        var source = await BlueprintFiles.BlueprintOfAsync(scenario, "SRC");
        var file = BlueprintFiles.Bare(source with { Metadata = source.Metadata with { Description = "檔案裡的說明" } });

        // Act
        var created = await CreateAsync(scenario, FromFile("FILE", file));
        var detail = await _host.Projects.GetAsync(scenario.Admin, "FILE", CancellationToken.None);

        // Assert
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
        var blueprint = detail.Value.Blueprint;
        using (Assert.EnterMultipleScope())
        {
            Assert.That(created.Value.BlueprintVersion, Is.EqualTo(1));
            Assert.That(created.Value.MyRole, Is.EqualTo("admin"));
            Assert.That(blueprint.Metadata.Key, Is.EqualTo("file"));
            Assert.That(blueprint.Metadata.Name, Is.EqualTo("從檔案開的專案"));
            Assert.That(blueprint.Metadata.Description, Is.EqualTo("檔案裡的說明"));
            Assert.That(blueprint.Metadata.BasedOn, Is.EqualTo(source.Metadata.BasedOn));
            Assert.That(blueprint.ItemTypes.Select(t => t.Key), Is.EqualTo(source.ItemTypes.Select(t => t.Key)));
            Assert.That(blueprint.Roles.Select(r => r.Key), Is.EqualTo(source.Roles.Select(r => r.Key)));
        }
    }

    [TestCase(DocumentFormat.Yaml)]
    [TestCase(DocumentFormat.Json)]
    public async Task CreateAsync_FromExportFile_IgnoresItsBaseVersionAndStartsAtVersionOne(DocumentFormat format)
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var file = BlueprintFiles.Export("SRC", 7, await BlueprintFiles.BlueprintOfAsync(scenario, "SRC"), format);

        // Act
        var created = await CreateAsync(scenario, FromFile("EXP", file));

        // Assert
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
        Assert.That(created.Value.BlueprintVersion, Is.EqualTo(1));
    }

    [Test]
    public async Task CreateAsync_FileStartingWithByteOrderMark_IsRead()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var source = await BlueprintFiles.BlueprintOfAsync(scenario, "SRC");

        // Act
        var bare = await CreateAsync(scenario, FromFile("BOM1", BlueprintFiles.WithByteOrderMark(BlueprintFiles.Bare(source))));
        var export = await CreateAsync(scenario, FromFile("BOM2", BlueprintFiles.WithByteOrderMark(BlueprintFiles.Export("SRC", 1, source))));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(bare.Succeeded, Is.True, () => bare.Failure!.Message);
            Assert.That(export.Succeeded, Is.True, () => export.Failure!.Message);
        }
    }

    [Test]
    public async Task CreateAsync_FromFileWithIncludeExamples_CreatesNoItems()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC", Scenario.AgencyProject);
        var file = BlueprintFiles.Bare(await BlueprintFiles.BlueprintOfAsync(scenario, "SRC"));

        // Act
        var created = await CreateAsync(scenario, FromFile("NOEX", file) with { IncludeExamples = true });
        var items = await _host.Items.ListAsync(scenario.Admin, "NOEX", new WorkItemQuery(), CancellationToken.None);

        // Assert
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
        Assert.That(items.Value.Items, Is.Empty);
    }

    [Test]
    public async Task CreateAsync_CopyFrom_CopiesTheStructureButNotMembersOrItems()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC", Scenario.AgencyProject);
        await scenario.MemberAsync("SRC", "editor");
        await scenario.CreateItemAsync("SRC", new NewWorkItem { Type = "task", Title = "來源的任務" });
        var source = await BlueprintFiles.BlueprintOfAsync(scenario, "SRC");

        // Act
        var created = await CreateAsync(scenario, new NewProject("COPY", "複製的專案", null) { CopyFrom = "SRC" });
        var detail = await _host.Projects.GetAsync(scenario.Admin, "COPY", CancellationToken.None);
        var items = await _host.Items.ListAsync(scenario.Admin, "COPY", new WorkItemQuery(), CancellationToken.None);

        // Assert
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(detail.Value.Blueprint.Metadata.Key, Is.EqualTo("copy"));
            Assert.That(detail.Value.Blueprint.Metadata.Name, Is.EqualTo("複製的專案"));
            Assert.That(detail.Value.Blueprint.Metadata.BasedOn, Is.EqualTo(source.Metadata.BasedOn));
            Assert.That(JsonSerializer.Serialize(detail.Value.Blueprint.Workflows), Is.EqualTo(JsonSerializer.Serialize(source.Workflows)));
            Assert.That(JsonSerializer.Serialize(detail.Value.Blueprint.ItemTypes), Is.EqualTo(JsonSerializer.Serialize(source.ItemTypes)));
            Assert.That(detail.Value.Members.Select(m => m.PersonId), Is.EqualTo(new[] { scenario.Admin.PersonId }));
            Assert.That(items.Value.Items, Is.Empty);
        }
    }

    [Test]
    public async Task CreateAsync_CopyFromAnArchivedProject_Succeeds()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("OLD");
        await _host.Projects.ArchiveAsync(scenario.Admin, "OLD", CancellationToken.None);

        // Act
        var created = await CreateAsync(scenario, new NewProject("NEW", "新的", null) { CopyFrom = "old" });

        // Assert
        Assert.That(created.Succeeded, Is.True, () => created.Failure!.Message);
    }

    [Test]
    public async Task CreateAsync_CopyFromAProjectOfAnotherOrganization_IsNotFoundLikeAMissingOne()
    {
        // Arrange
        var other = new Scenario(_host);
        await other.CreateProjectAsync("THEIRS");
        var scenario = new Scenario(_host);

        // Act
        var foreign = await CreateAsync(scenario, new NewProject("NEW1", "新的", null) { CopyFrom = "THEIRS" });
        var missing = await CreateAsync(scenario, new NewProject("NEW2", "新的", null) { CopyFrom = "NOPE" });

        // Assert
        foreach (var result in new[] { foreign, missing })
        {
            using (Assert.EnterMultipleScope())
            {
                Assert.That(result.Failure!.Kind, Is.EqualTo(FailureKind.Invalid));
                Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ProjectCopySourceNotFound));
                Assert.That(result.Failure.Details.Select(d => d.Path), Is.EqualTo(new[] { "copyFrom" }));
            }
        }
    }

    [Test]
    public async Task CreateAsync_NoSource_IsSourceRequired()
    {
        // Arrange
        var scenario = new Scenario(_host);

        // Act
        var result = await CreateAsync(scenario, new NewProject("WEB", "官網", null));

        // Assert
        AssertSingleProblem(result, WorkErrorCodes.ProjectSourceRequired, "source");
    }

    [Test]
    public async Task CreateAsync_MoreThanOneSource_IsSourceConflict()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");

        // Act
        var result = await CreateAsync(scenario, new NewProject("WEB", "官網", Scenario.SimpleTasks) { CopyFrom = "SRC" });

        // Assert
        AssertSingleProblem(result, WorkErrorCodes.ProjectSourceConflict, "source");
    }

    [Test]
    public async Task CreateAsync_BrokenFile_ListsEveryIssueUnderProjectBlueprintInvalid()
    {
        // Arrange
        var scenario = new Scenario(_host);
        var file = new BlueprintDocument("apiVersion: kumi.dev/v0\nkind: nope\n", DocumentFormat.Yaml);

        // Act
        var result = await CreateAsync(scenario, FromFile("BAD", file));

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure!.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
            Assert.That(result.Failure.Details, Is.Not.Empty);
            Assert.That(result.Failure.Details.Select(d => d.Path), Does.Contain("/apiVersion"));
            Assert.That(result.Failure.Details.Select(d => d.Code), Has.None.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
        }

        var projects = await _host.Projects.ListAsync(scenario.Admin, CancellationToken.None);
        Assert.That(projects, Is.Empty, "有問題的檔案不能留下專案");
    }

    [Test]
    public async Task CreateAsync_BrokenExportFile_ReportsPathsUnderBlueprint()
    {
        // Arrange
        var scenario = new Scenario(_host);
        var file = new BlueprintDocument("baseVersion: 1\nblueprint:\n  apiVersion: kumi.dev/v0\n  kind: nope\n", DocumentFormat.Yaml);

        // Act
        var result = await CreateAsync(scenario, FromFile("BAD", file));

        // Assert
        Assert.That(result.Failure!.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
        Assert.That(result.Failure.Details.Select(d => d.Path), Has.Some.StartWith("/blueprint"));
    }

    [Test]
    public async Task CreateAsync_BrokenFileAndBadKeyAndName_ReportsAllOfThem()
    {
        // Arrange
        var scenario = new Scenario(_host);
        var file = new BlueprintDocument("not: a blueprint\n", DocumentFormat.Yaml);

        // Act
        var result = await CreateAsync(scenario, new NewProject("web", "", null) { Blueprint = file });

        // Assert
        var codes = result.Failure!.Details.Select(d => d.Code).ToArray();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ProjectKeyInvalid));
            Assert.That(codes.Take(2), Is.EqualTo(new[] { WorkErrorCodes.ProjectKeyInvalid, WorkErrorCodes.ProjectNameRequired }));
            Assert.That(codes.Length, Is.GreaterThan(2), "檔案的問題也在裡面");
        }
    }

    [Test]
    public async Task CreateAsync_FromFileByANonAdmin_IsForbidden()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var file = BlueprintFiles.Bare(await BlueprintFiles.BlueprintOfAsync(scenario, "SRC"));

        // Act
        var result = await _host.Projects.CreateAsync(scenario.Person(), FromFile("NEW", file), CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
    }

    private static ProjectBlueprint WithNulInFirstStateName(ProjectBlueprint blueprint) =>
        blueprint.Workflow(blueprint.Workflows[0].Key, w => w with { States = [w.States[0] with { Name = "壞\0名稱" }, .. w.States.Skip(1)] });

    [Test]
    public async Task CreateAsync_FileWithNulInAName_IsBlueprintInvalidInsteadOfAServerError()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var file = BlueprintFiles.Bare(WithNulInFirstStateName(await BlueprintFiles.BlueprintOfAsync(scenario, "SRC")));

        // Act
        var result = await CreateAsync(scenario, FromFile("NUL", file));
        var projects = await _host.Projects.ListAsync(scenario.Admin, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure!.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
            Assert.That(result.Failure.Details.Select(d => d.Path), Has.Some.Contain("/states/0/name"));
            Assert.That(projects.Select(p => p.Key), Is.EqualTo(new[] { "SRC" }));
        }
    }

    [Test]
    public async Task CreateAsync_FileWithNulAndBadKey_ReportsBothKinds()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var file = BlueprintFiles.Bare(WithNulInFirstStateName(await BlueprintFiles.BlueprintOfAsync(scenario, "SRC")));

        // Act
        var result = await CreateAsync(scenario, FromFile("bad", file));

        // Assert
        var codes = result.Failure!.Details.Select(d => d.Code).ToArray();
        using (Assert.EnterMultipleScope())
        {
            Assert.That(codes, Does.Contain(WorkErrorCodes.ProjectKeyInvalid));
            Assert.That(codes, Does.Contain(WorkErrorCodes.ChangeSetInvalid), "藍圖檔的問題不因為代號有問題就不查");
        }
    }

    [Test]
    public async Task CheckNewProjectAsync_FileWithNulInAName_IsBlueprintInvalid()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var file = BlueprintFiles.Bare(WithNulInFirstStateName(await BlueprintFiles.BlueprintOfAsync(scenario, "SRC")));

        // Act
        var result = await _host.Projects.CheckNewProjectAsync(scenario.Admin, FromFile("CHK", file), CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
    }

    [Test]
    public async Task CheckNewProjectAsync_BrokenFile_IsBlueprintInvalidAndWritesNothing()
    {
        // Arrange
        var scenario = new Scenario(_host);
        var file = new BlueprintDocument("{ \"x\": 1 }", DocumentFormat.Json);

        // Act
        var result = await _host.Projects.CheckNewProjectAsync(scenario.Admin, FromFile("CHK", file), CancellationToken.None);

        // Assert
        Assert.That(result.Failure?.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
    }

    [Test]
    public async Task CheckNewProjectAsync_ValidCopy_Succeeds()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");

        // Act
        var result = await _host.Projects.CheckNewProjectAsync(
            scenario.Admin, new NewProject("CHK", "檢查", null) { CopyFrom = "SRC" }, CancellationToken.None);

        // Assert
        Assert.That(result.Succeeded, Is.True, () => result.Failure!.Message);
    }

    private static void AssertSingleProblem<T>(Result<T> result, string code, string path)
    {
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure!.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(result.Failure.Code, Is.EqualTo(code));
            Assert.That(result.Failure.Details.Select(d => (d.Code, d.Path)), Is.EqualTo(new[] { (code, path) }));
        }
    }
}
