using System.Text.Json;
using PmTool.Abstractions;
using PmTool.Blueprint;
using PmTool.Blueprint.Model;
using PmTool.Blueprint.Planning;

namespace PmTool.Work.Tests.ChangeSets;

/// <summary>把藍圖檔匯進既有的專案：以目前的版本為基準送出變更集，metadata 保留專案現在的。</summary>
[TestFixture]
public sealed class BlueprintImportTests
{
    private const string DefaultSummary = "從藍圖檔匯入";

    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    // 藍圖裡有清單，record 的相等比的是參考；比寫出來的 JSON 才是比內容。
    private static readonly SameJsonComparer SameJson = new();

    private static ProjectBlueprint RenameFirstState(ProjectBlueprint blueprint) =>
        blueprint.Workflow(blueprint.Workflows[0].Key, w => w with { States = [w.States[0] with { Name = "改過的名稱" }, .. w.States.Skip(1)] });

    private sealed class SameJsonComparer : IEqualityComparer<object>
    {
        public new bool Equals(object? x, object? y) => JsonSerializer.Serialize(x) == JsonSerializer.Serialize(y);

        public int GetHashCode(object obj) => JsonSerializer.Serialize(obj).GetHashCode(StringComparison.Ordinal);
    }

    private Task<Result<ChangeSetDetail>> ImportAsync(Scenario scenario, string key, BlueprintDocument file, string? summary = null, Actor? actor = null) =>
        _host.Changes.ImportAsync(actor ?? scenario.Admin, key, file, summary, CancellationToken.None);

    [Test]
    public async Task ImportAsync_ExportFileOfAnotherProject_ProposesAgainstTheCurrentVersionAndAppliesTheStructure()
    {
        // Arrange：目標專案已經改過一版（第 2 版），檔案是別的專案在第 1 版匯出的。
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("SRC", Scenario.AgencyProject);
        await scenario.CreateProjectAsync("TGT", Scenario.AgencyProject);
        var edited = await ChangeSetDrafts.ProposeAsync(scenario, "TGT", RenameFirstState);
        await _host.Changes.ApplyAsync(scenario.Admin, "TGT", edited.ChangeSet.Number, CancellationToken.None);
        var source = await BlueprintFiles.BlueprintOfAsync(scenario, "SRC");
        var before = await BlueprintFiles.BlueprintOfAsync(scenario, "TGT");
        var file = BlueprintFiles.Export("SRC", 1, source);

        // Act
        var proposed = await ImportAsync(scenario, "TGT", file);
        var applied = await _host.Changes.ApplyAsync(scenario.Admin, "TGT", proposed.Value.ChangeSet.Number, CancellationToken.None);
        var after = await BlueprintFiles.BlueprintOfAsync(scenario, "TGT");

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => proposed.Failure!.Message);
        Assert.That(applied.Succeeded, Is.True, () => applied.Failure!.Message);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(before.Workflows, Is.Not.EqualTo(source.Workflows).Using(SameJson));
            Assert.That(proposed.Value.ChangeSet.Status, Is.EqualTo(ChangeSetStatus.Pending));
            Assert.That(proposed.Value.ChangeSet.BaseVersion, Is.EqualTo(2), "基準是專案目前的版本，不是檔案裡的 baseVersion");
            Assert.That(proposed.Value.ChangeSet.Summary, Is.EqualTo(DefaultSummary));
            Assert.That(proposed.Value.Blueprint.Metadata, Is.EqualTo(before.Metadata), "匯入只換結構，metadata 保留專案現在的");
            Assert.That(after.Metadata, Is.EqualTo(before.Metadata));
            Assert.That(after.ItemTypes, Is.EqualTo(source.ItemTypes).Using(SameJson));
            Assert.That(after.Workflows, Is.EqualTo(source.Workflows).Using(SameJson));
            Assert.That(after.Roles, Is.EqualTo(source.Roles).Using(SameJson));
        }
    }

    [Test]
    public async Task ImportAsync_BareBlueprintWithByteOrderMark_IsAccepted()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var blueprint = await BlueprintFiles.BlueprintOfAsync(scenario, "TGT");
        var file = BlueprintFiles.WithByteOrderMark(BlueprintFiles.Bare(RenameFirstState(blueprint)));

        // Act
        var proposed = await ImportAsync(scenario, "TGT", file);

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => proposed.Failure!.Message);
        Assert.That(proposed.Value.Changes, Is.Not.Empty);
    }

    [Test]
    public async Task ImportAsync_SameBlueprintAsTheCurrentOne_IsStillProposedWithoutChanges()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var file = BlueprintFiles.Export("TGT", 1, await BlueprintFiles.BlueprintOfAsync(scenario, "TGT"));

        // Act
        var proposed = await ImportAsync(scenario, "TGT", file);

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => proposed.Failure!.Message);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(proposed.Value.Changes, Is.Empty);
            Assert.That(proposed.Value.ChangeSet.Number, Is.EqualTo(1));
        }
    }

    [Test]
    public async Task ImportAsync_SummaryComesFromTheArgumentThenTheFileThenTheDefault()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var blueprint = await BlueprintFiles.BlueprintOfAsync(scenario, "TGT");
        var withSummary = new BlueprintDocument(ChangeSetDrafts.Json(9, blueprint, summary: "檔案裡的摘要"), DocumentFormat.Json);
        var withoutSummary = new BlueprintDocument(ChangeSetDrafts.Json(9, blueprint, summary: null), DocumentFormat.Json);

        // Act
        var fromArgument = await ImportAsync(scenario, "TGT", withSummary, "參數的摘要");
        var fromFile = await ImportAsync(scenario, "TGT", withSummary);
        var blankArgument = await ImportAsync(scenario, "TGT", withSummary, "  ");
        var fromDefault = await ImportAsync(scenario, "TGT", withoutSummary);

        // Assert
        Assert.That(
            new[] { fromArgument, fromFile, blankArgument, fromDefault }.Select(r => r.Value.ChangeSet.Summary),
            Is.EqualTo(new[] { "參數的摘要", "檔案裡的摘要", "檔案裡的摘要", DefaultSummary }));
    }

    [Test]
    public async Task ImportAsync_ExportFileWithMigrations_CarriesThemIntoTheChangeSet()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var item = await scenario.CreateTaskAsync("TGT");
        await _host.Items.TransitionAsync(scenario.Admin, item.Key, "doing", CancellationToken.None);
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutState("task_flow", "doing");
        var without = new BlueprintDocument(ChangeSetDrafts.Json(1, smaller), DocumentFormat.Json);
        var with = new BlueprintDocument(ChangeSetDrafts.Json(1, smaller, BlueprintEdits.Moves(("task_flow", "doing", "todo"))), DocumentFormat.Json);

        // Act
        var missingMove = await ImportAsync(scenario, "TGT", without);
        var carried = await ImportAsync(scenario, "TGT", with);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(missingMove.Failure!.Code, Is.EqualTo(WorkErrorCodes.ChangeSetInvalid));
            Assert.That(missingMove.Failure.Details.Select(d => d.Code), Does.Contain(IssueCodes.PlanStateMoveRequired));
            Assert.That(carried.Succeeded, Is.True, () => carried.Failure!.Message);
            Assert.That(carried.Value.Impacts, Is.Not.Empty);
        }
    }

    [Test]
    public async Task ImportAsync_BrokenFile_IsChangeSetInvalidAndStoresNothing()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");

        // Act
        var result = await ImportAsync(scenario, "TGT", new BlueprintDocument("apiVersion: nope\n", DocumentFormat.Yaml));
        var list = await _host.Changes.ListAsync(scenario.Admin, "TGT", CancellationToken.None);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure!.Kind, Is.EqualTo(FailureKind.Invalid));
            Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ChangeSetInvalid));
            Assert.That(result.Failure.Details.Select(d => d.Path), Does.Contain("/apiVersion"));
            Assert.That(list.Value, Is.Empty);
        }
    }

    [Test]
    public async Task ImportAsync_SummaryLongerThanTheLimit_IsChangeSetInvalid()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var file = BlueprintFiles.Bare(await BlueprintFiles.BlueprintOfAsync(scenario, "TGT"));

        // Act
        var result = await ImportAsync(scenario, "TGT", file, new string('長', WorkRules.MaxChangeSetSummaryLength + 1));

        // Assert
        Assert.That(result.Failure!.Code, Is.EqualTo(WorkErrorCodes.ChangeSetInvalid));
    }

    [Test]
    public async Task ImportAsync_MemberWithoutProposePermission_IsForbidden()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var viewer = await scenario.MemberAsync("TGT", "viewer");
        var file = BlueprintFiles.Bare(await BlueprintFiles.BlueprintOfAsync(scenario, "TGT"));

        // Act
        var result = await ImportAsync(scenario, "TGT", file, actor: viewer);

        // Assert
        Assert.That(result.Failure!.Kind, Is.EqualTo(FailureKind.Forbidden));
    }

    [Test]
    public async Task ImportAsync_ProjectYouCannotSee_IsNotFound()
    {
        // Arrange
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        var file = BlueprintFiles.Bare(await BlueprintFiles.BlueprintOfAsync(scenario, "TGT"));

        // Act
        var stranger = await ImportAsync(scenario, "TGT", file, actor: scenario.Person());
        var missing = await ImportAsync(scenario, "NOPE", file);

        // Assert
        using (Assert.EnterMultipleScope())
        {
            Assert.That(stranger.Failure!.Kind, Is.EqualTo(FailureKind.NotFound));
            Assert.That(missing.Failure!.Kind, Is.EqualTo(FailureKind.NotFound));
        }
    }
}
