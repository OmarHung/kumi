using System.Text.Json;
using PmTool.Abstractions;
using PmTool.Blueprint;

namespace PmTool.Work.Tests.Projects;

/// <summary>開專案前預覽藍圖檔或來源專案：什麼都不寫，形狀和模板的預覽一樣。</summary>
[TestFixture]
public sealed class BlueprintPreviewTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    // 預覽裡有清單，record 的相等比的是參考；比寫出來的 JSON 才是比內容。
    private static string Json<T>(T value) => JsonSerializer.Serialize(value);

    [Test]
    public async Task PreviewBlueprintAsync_File_ShowsTheSameShapeAsTheTemplateSummary()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC", Scenario.AgencyProject);
        var file = BlueprintFiles.Export("SRC", 1, await BlueprintFiles.BlueprintOfAsync(scenario, "SRC"));
        var summary = _host.Projects.ListTemplates().Single(t => t.Key == Scenario.AgencyProject);

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, file, null, CancellationToken.None);
        var projects = await _host.Projects.ListAsync(scenario.Admin, CancellationToken.None);

        // Assert
        Assert.That(preview.Succeeded, Is.True, () => preview.Failure!.Message);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(Json(preview.Value.Workflows), Is.EqualTo(Json(summary.Workflows)));
            Assert.That(Json(preview.Value.Parents), Is.EqualTo(Json(summary.Parents)));
            Assert.That(preview.Value.FieldNames, Is.EqualTo(summary.FieldNames));
            Assert.That(preview.Value.Name, Is.EqualTo("範例專案 SRC"));
            Assert.That(projects.Select(p => p.Key), Is.EqualTo(new[] { "SRC" }), "預覽不建立專案");
        }
    }

    [Test]
    public async Task PreviewBlueprintAsync_CopyFrom_ShowsTheSourceProjectsStructure()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC", Scenario.AgencyProject);
        var summary = _host.Projects.ListTemplates().Single(t => t.Key == Scenario.AgencyProject);

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, null, "SRC", CancellationToken.None);

        // Assert
        Assert.That(preview.Succeeded, Is.True, () => preview.Failure!.Message);
        Assert.That(Json(preview.Value.Workflows), Is.EqualTo(Json(summary.Workflows)));
    }

    [Test]
    public async Task PreviewBlueprintAsync_FileWithBom_IsRead()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var file = BlueprintFiles.WithByteOrderMark(BlueprintFiles.Bare(await BlueprintFiles.BlueprintOfAsync(scenario, "SRC")));

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, file, null, CancellationToken.None);

        // Assert
        Assert.That(preview.Succeeded, Is.True, () => preview.Failure!.Message);
    }

    [Test]
    public async Task PreviewBlueprintAsync_BrokenFile_IsBlueprintInvalidWithEveryIssue()
    {
        // Arrange
        var scenario = new Scenario(_host);

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(
            scenario.Admin, new BlueprintDocument("nope: 1\n", DocumentFormat.Yaml), null, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(preview.Failure!.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(preview.Failure.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
            Assert.That(preview.Failure.Details, Is.Not.Empty);
        }
    }

    [Test]
    public async Task PreviewBlueprintAsync_FileWithNulInAName_IsBlueprintInvalid()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");
        var source = await BlueprintFiles.BlueprintOfAsync(scenario, "SRC");
        var file = BlueprintFiles.Bare(source.Workflow(
            source.Workflows[0].Key, w => w with { States = [w.States[0] with { Name = "壞\0名稱" }, .. w.States.Skip(1)] }));

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, file, null, CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(preview.Failure!.Code, Is.EqualTo(WorkErrorCodes.ProjectBlueprintInvalid));
            Assert.That(preview.Failure.Details.Select(d => d.Path), Has.Some.Contain("/states/0/name"));
        }
    }

    [Test]
    public async Task PreviewBlueprintAsync_UnknownCopySource_IsCopySourceNotFound()
    {
        // Arrange
        var scenario = new Scenario(_host);

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, null, "NOPE", CancellationToken.None);

        // Assert
        Assert.That(preview.Failure!.Code, Is.EqualTo(WorkErrorCodes.ProjectCopySourceNotFound));
        Assert.That(preview.Failure.Details.Single().Path, Is.EqualTo("copyFrom"));
    }

    [Test]
    public async Task PreviewBlueprintAsync_NoneOrBothSources_AreSourceProblems()
    {
        // Arrange
        var scenario = new Scenario(_host);
        var file = new BlueprintDocument("{}", DocumentFormat.Json);

        // Act
        var none = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, null, null, CancellationToken.None);
        var both = await _host.Projects.PreviewBlueprintAsync(scenario.Admin, file, "SRC", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(none.Failure!.Code, Is.EqualTo(WorkErrorCodes.ProjectSourceRequired));
            Assert.That(both.Failure!.Code, Is.EqualTo(WorkErrorCodes.ProjectSourceConflict));
            Assert.That(both.Failure.Details.Single().Path, Is.EqualTo("source"));
        }
    }

    [Test]
    public async Task PreviewBlueprintAsync_NonAdmin_IsForbidden()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC");

        // Act
        var preview = await _host.Projects.PreviewBlueprintAsync(scenario.Person(), null, "SRC", CancellationToken.None);

        // Assert
        Assert.That(preview.Failure?.Kind, Is.EqualTo(FailureKind.Forbidden));
    }
}
