using PmTool.Abstractions;
using PmTool.Blueprint;
using PmTool.Blueprint.Model;
using PmTool.Blueprint.Planning;

namespace PmTool.Work.Tests.ChangeSets;

/// <summary>
/// 匯進既有專案時，伺服器替檔案沒寫到、而且不會動到任何資料的搬移與欄位刪除補上指示；
/// 會動到資料的一律要檔案自己寫明。
/// </summary>
[TestFixture]
public sealed class BlueprintImportMigrationTests
{
    private WorkTestHost _host = null!;

    [OneTimeSetUp]
    public async Task StartAsync() => _host = await WorkTestHost.StartAsync();

    [OneTimeTearDown]
    public async Task StopAsync() => await _host.DisposeAsync();

    private static BlueprintDocument FileOf(ProjectBlueprint blueprint, MigrationHints? migrations = null) =>
        new(ChangeSetDrafts.Json(1, blueprint, migrations), DocumentFormat.Json);

    private Task<Result<ChangeSetDetail>> ImportAsync(Scenario scenario, BlueprintDocument file) =>
        _host.Changes.ImportAsync(scenario.Admin, "TGT", file, null, CancellationToken.None);

    private async Task<Scenario> ScenarioWithProjectAsync()
    {
        var scenario = new Scenario(_host);
        await scenario.CreateProjectAsync("TGT");
        return scenario;
    }

    [Test]
    public async Task ImportAsync_RemovedStateWithNoItems_GetsAMoveToTheFirstStateAndCanBeApplied()
    {
        // Arrange
        var scenario = await ScenarioWithProjectAsync();
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutState("task_flow", "doing");

        // Act
        var proposed = await ImportAsync(scenario, FileOf(smaller));
        var applied = proposed.Succeeded
            ? await _host.Changes.ApplyAsync(scenario.Admin, "TGT", proposed.Value.ChangeSet.Number, CancellationToken.None)
            : proposed;

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => ChangeSetDrafts.Describe(proposed.Failure!));
        Assert.That(applied.Succeeded, Is.True, () => ChangeSetDrafts.Describe(applied.Failure!));
        var move = proposed.Value.Impacts.Select(i => i.Impact).OfType<StateMoveImpact>().Single();
        using (Assert.EnterMultipleScope())
        {
            Assert.That((move.Workflow, move.From, move.To), Is.EqualTo(("task_flow", "doing", "todo")));
            Assert.That(proposed.Value.Impacts.Single().Affected, Is.Zero);
            Assert.That((await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).Workflows[0].States.Select(s => s.Key), Is.EqualTo(new[] { "todo", "done" }));
        }
    }

    [Test]
    public async Task ImportAsync_RemovedStateThatOnlyADeletedItemIsIn_StillGetsTheMove()
    {
        // Arrange：刪除的項目不算（和變更集的影響一樣），之後復原時再照當時的藍圖對應。
        var scenario = await ScenarioWithProjectAsync();
        var item = await scenario.CreateTaskAsync("TGT");
        await _host.Items.TransitionAsync(scenario.Admin, item.Key, "doing", CancellationToken.None);
        var deleted = await _host.Items.DeleteAsync(scenario.Admin, item.Key, CancellationToken.None);
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutState("task_flow", "doing");

        // Act
        var proposed = await ImportAsync(scenario, FileOf(smaller));

        // Assert
        Assert.That(deleted.Succeeded, Is.True, () => deleted.Failure!.Message);
        Assert.That(proposed.Succeeded, Is.True, () => ChangeSetDrafts.Describe(proposed.Failure!));
    }

    [Test]
    public async Task ImportAsync_RemovedStateWithItems_IsRefusedAndNamesTheStateAndTheCount()
    {
        // Arrange
        var scenario = await ScenarioWithProjectAsync();
        foreach (var title in new[] { "甲", "乙" })
        {
            var item = await scenario.CreateTaskAsync("TGT", title);
            await _host.Items.TransitionAsync(scenario.Admin, item.Key, "doing", CancellationToken.None);
        }

        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutState("task_flow", "doing");

        // Act
        var result = await ImportAsync(scenario, FileOf(smaller));
        var list = await _host.Changes.ListAsync(scenario.Admin, "TGT", CancellationToken.None);

        // Assert
        var detail = result.Failure!.Details.Single(d => d.Code == IssueCodes.PlanStateMoveRequired);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ChangeSetInvalid));
            Assert.That(detail.Message, Does.Contain("任務流程").And.Contain("進行中").And.Contain("2 個項目").And.Contain("migrations.moveStates"));
            Assert.That(list.Value, Is.Empty);
        }
    }

    [Test]
    public async Task ImportAsync_MoveWrittenInTheFile_IsNotOverwritten()
    {
        // Arrange
        var scenario = await ScenarioWithProjectAsync();
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutState("task_flow", "doing");
        var file = FileOf(smaller, BlueprintEdits.Moves(("task_flow", "doing", "done")));

        // Act
        var proposed = await ImportAsync(scenario, file);

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => ChangeSetDrafts.Describe(proposed.Failure!));
        Assert.That(proposed.Value.Impacts.Select(i => i.Impact).OfType<StateMoveImpact>().Single().To, Is.EqualTo("done"));
    }

    [Test]
    public async Task ProposeAsync_RemovedStateWithoutAMove_StillNeedsTheExplicitInstruction()
    {
        // Arrange：自動補指示只在匯入這條路上，送出一份變更集照舊要明講。
        var scenario = await ScenarioWithProjectAsync();

        // Act
        var result = await ChangeSetDrafts.TryProposeAsync(scenario, "TGT", b => b.WithoutState("task_flow", "doing"));

        // Assert
        Assert.That(result.Failure!.Details.Select(d => d.Code), Does.Contain(IssueCodes.PlanStateMoveRequired));
    }

    [Test]
    public async Task ImportAsync_RemovedFieldWithNoValues_GetsADropAndCanBeApplied()
    {
        // Arrange
        var scenario = await ScenarioWithProjectAsync();
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutField("notes");

        // Act
        var proposed = await ImportAsync(scenario, FileOf(smaller));
        var applied = proposed.Succeeded
            ? await _host.Changes.ApplyAsync(scenario.Admin, "TGT", proposed.Value.ChangeSet.Number, CancellationToken.None)
            : proposed;

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => ChangeSetDrafts.Describe(proposed.Failure!));
        Assert.That(applied.Succeeded, Is.True, () => ChangeSetDrafts.Describe(applied.Failure!));
        Assert.That(proposed.Value.Impacts.Select(i => i.Impact).OfType<FieldDropImpact>().Single().Field, Is.EqualTo("notes"));
    }

    [Test]
    public async Task ImportAsync_RemovedFieldWithValues_IsRefusedAndNamesTheFieldAndTheCount()
    {
        // Arrange
        var scenario = await ScenarioWithProjectAsync();
        await scenario.CreateItemAsync("TGT", new NewWorkItem { Type = "task", Title = "有備註", Fields = Scenario.Fields(("notes", "內容")) });
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutField("notes");

        // Act
        var result = await ImportAsync(scenario, FileOf(smaller));

        // Assert
        var detail = result.Failure!.Details.Single(d => d.Code == IssueCodes.PlanFieldDropRequired);
        using (Assert.EnterMultipleScope())
        {
            Assert.That(result.Failure.Code, Is.EqualTo(WorkErrorCodes.ChangeSetInvalid));
            Assert.That(detail.Message, Does.Contain("備註").And.Contain("1 個項目").And.Contain("migrations.dropFields"));
        }
    }

    [Test]
    public async Task ImportAsync_DropWrittenInTheFile_IsKeptOnceEvenWhenValuesExist()
    {
        // Arrange
        var scenario = await ScenarioWithProjectAsync();
        await scenario.CreateItemAsync("TGT", new NewWorkItem { Type = "task", Title = "有備註", Fields = Scenario.Fields(("notes", "內容")) });
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutField("notes");

        // Act
        var proposed = await ImportAsync(scenario, FileOf(smaller, BlueprintEdits.Drops("notes")));

        // Assert
        Assert.That(proposed.Succeeded, Is.True, () => ChangeSetDrafts.Describe(proposed.Failure!));
        var drop = proposed.Value.Impacts.Single(i => i.Impact is FieldDropImpact);
        Assert.That(drop.Affected, Is.EqualTo(1));
    }

    [Test]
    public async Task ImportAsync_OneBlockedAndOneFillable_ReportsOnlyTheBlockedOne()
    {
        // Arrange：doing 有項目、備註沒有值；只該擋 doing，備註不必檔案另外寫。
        var scenario = await ScenarioWithProjectAsync();
        var item = await scenario.CreateTaskAsync("TGT");
        await _host.Items.TransitionAsync(scenario.Admin, item.Key, "doing", CancellationToken.None);
        var smaller = (await BlueprintFiles.BlueprintOfAsync(scenario, "TGT")).WithoutState("task_flow", "doing").WithoutField("notes");

        // Act
        var result = await ImportAsync(scenario, FileOf(smaller));

        // Assert
        Assert.That(result.Failure!.Details.Select(d => d.Code), Is.EqualTo(new[] { IssueCodes.PlanStateMoveRequired }));
    }
}
