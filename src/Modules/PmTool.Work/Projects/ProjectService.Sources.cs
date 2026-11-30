using PmTool.Abstractions;
using PmTool.Blueprint;
using PmTool.Blueprint.Model;
using PmTool.Work.Access;
using PmTool.Work.Blueprints;
using PmTool.Work.ChangeSets;
using PmTool.Work.Common;
using PmTool.Work.Templates;

namespace PmTool.Work.Projects;

/// <summary>新專案的藍圖來源：模板、藍圖檔、複製既有的專案。建立、開專案前的檢查與預覽共用這裡的讀法。</summary>
internal sealed partial class ProjectService
{
    /// <summary>藍圖檔記在專案那一欄的值。欄位只是紀錄，程式不讀它。</summary>
    private const string CustomTemplateColumn = "custom";

    public async Task<Result<BlueprintPreview>> PreviewBlueprintAsync(
        Actor actor, BlueprintDocument? document, string? copyFrom, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(actor);
        if (!actor.IsOrganizationAdmin)
        {
            return WorkFailures.Forbidden("只有組織管理員可以開新專案。");
        }

        if (NewProjectRules.PreviewSourceProblem(document, copyFrom) is { } sourceProblem)
        {
            return WorkFailures.Invalid([sourceProblem]);
        }

        var loaded = await LoadSourceAsync(actor, document, copyFrom, cancellationToken);
        if (loaded.Missing is { } missing)
        {
            return WorkFailures.Invalid([missing]);
        }

        var issues = loaded.Issues;
        if (loaded.Blueprint is { } blueprint && issues.Count == 0)
        {
            issues = IssuesOf(Prepare(blueprint));
        }

        return issues.Count > 0 || loaded.Blueprint is null
            ? BlueprintInvalid(issues)
            : BlueprintPreviews.Of(loaded.Blueprint);
    }

    /// <summary>
    /// 開專案與開專案前的檢查共用：代號、名稱、說明、來源的問題，加上藍圖檔或複製來的藍圖的問題，一次回齊。
    /// 模板是內嵌的、壞了是程式的錯，照舊丟例外；藍圖檔與來源專案是使用者給的，問題回給使用者。
    /// </summary>
    private async Task<Result<ResolvedProject>> ResolveNewProjectAsync(Actor actor, NewProject project, CancellationToken cancellationToken)
    {
        var intake = NewProjectRules.Check(project, templates);
        var problems = intake.Problems.ToList();
        var blueprintIssues = new List<FailureDetail>();
        ResolvedProject? resolved = null;

        if (intake.Source == ProjectSource.Template && intake.Template is { } template && problems.Count == 0)
        {
            var (document, schema) = PrepareBlueprint(template, intake.Key, intake.Name);
            var examples = project.IncludeExamples ? template.ExampleSet : ExampleSet.Empty;
            resolved = new ResolvedProject(intake.Key, intake.Name, intake.Description, document, schema, template.Key, examples);
        }
        else if (intake.Source is ProjectSource.Blueprint or ProjectSource.Copy)
        {
            var loaded = await LoadSourceAsync(actor, project.Blueprint, project.CopyFrom, cancellationToken);
            problems.AddRange(loaded.Missing is null ? [] : [loaded.Missing]);
            blueprintIssues.AddRange(loaded.Issues);
            // 代號或名稱有問題時也照樣算藍圖：使用者一次看到所有要改的地方，不用改完一個再冒出下一個。
            if (loaded.Blueprint is { } source && blueprintIssues.Count == 0)
            {
                var blueprint = source with { Metadata = NewProjectMetadata(source.Metadata, intake) };
                var prepared = Prepare(blueprint);
                blueprintIssues.AddRange(IssuesOf(prepared));
                resolved = prepared.Schema is { } schema && blueprintIssues.Count == 0
                    ? new ResolvedProject(
                        intake.Key, intake.Name, intake.Description, prepared.Document, schema, loaded.TemplateColumn!, ExampleSet.Empty)
                    : null;
            }
        }

        if (problems.Count > 0)
        {
            return WorkFailures.Invalid([.. problems, .. blueprintIssues]);
        }

        return blueprintIssues.Count > 0 ? BlueprintInvalid(blueprintIssues) : resolved!;
    }

    // key、name 換成新專案的；description 與 basedOn 照來源（檔案或被複製的專案）。
    private static BlueprintMetadata NewProjectMetadata(BlueprintMetadata source, ProjectIntake intake) => new()
    {
        Key = intake.Key.ToLowerInvariant(),
        Name = intake.Name,
        Description = source.Description,
        BasedOn = source.BasedOn,
    };

    private async Task<LoadedSource> LoadSourceAsync(
        Actor actor, BlueprintDocument? document, string? copyFrom, CancellationToken cancellationToken)
    {
        if (document is not null)
        {
            var imported = BlueprintImport.Read(validator, BlueprintFileText.StripByteOrderMark(document.Text), document.Format);
            return imported.IsValid
                ? new LoadedSource(imported.Blueprint, CustomTemplateColumn, null, [])
                : new LoadedSource(null, null, null, [.. imported.Report.Issues.Select(Detail)]);
        }

        // 看不到、沒有 blueprint.read 與不存在一律同一個回答，不透露別人的專案存在。
        await using var db = await contexts.CreateDbContextAsync(cancellationToken);
        var access = await ProjectAccess.LoadAsync(db, cache, actor, copyFrom, cancellationToken);
        return access is { } source && source.Can(WorkPermissions.BlueprintRead)
            ? new LoadedSource(source.Schema.Blueprint, source.Project.Template, null, [])
            : new LoadedSource(
                null,
                null,
                new FailureDetail(
                    WorkErrorCodes.ProjectCopySourceNotFound, NewProjectRules.CopyFromPath, $"找不到可以複製的專案{TextRules.Quote(copyFrom)}。"),
                []);
    }

    /// <summary>算一次計畫、寫成文件並照讀回來的方式驗證：存進去的文件之後每次都要讀得回來。</summary>
    private PreparedBlueprint Prepare(ProjectBlueprint blueprint)
    {
        var plan = planner.Plan(null, 0, new ChangeSetRequest { BaseVersion = 0, Blueprint = blueprint });
        var document = BlueprintSerializer.ToJson(blueprint);
        var readBack = validator.ValidateBlueprint(document, DocumentFormat.Json);
        var issues = plan.Report.Issues.Concat(readBack.Report.Issues).ToArray();
        return new PreparedBlueprint(
            document, issues.Length == 0 && readBack.Blueprint is { } stored ? ProjectSchema.From(stored) : null, issues);
    }

    /// <summary>
    /// 計畫與讀回來的驗證，加上存不進資料庫的字元：藍圖的驗證不管名稱與說明裡的控制字元，
    /// 但 PostgreSQL 存不下 NUL；規則和匯進既有專案的路同一份（<see cref="ChangeSetText"/>），路徑相對於藍圖本身。
    /// </summary>
    private static List<FailureDetail> IssuesOf(PreparedBlueprint prepared) =>
        [.. prepared.Issues.Select(Detail), .. ChangeSetText.Problems(null, prepared.Document)];

    private static Failure BlueprintInvalid(IReadOnlyList<FailureDetail> issues)
    {
        // 理論上不會沒有問題；真的沒有時也要回得出訊息，不能讓檢查失敗本身變成 500。
        var first = issues.Count > 0 ? issues[0].Message : "藍圖讀不出來。";
        var more = issues.Count > 1 ? $"（另外還有 {issues.Count - 1} 個問題）" : string.Empty;
        return new Failure(FailureKind.Invalid, WorkErrorCodes.ProjectBlueprintInvalid, $"藍圖沒有通過檢查：{first}{more}")
        {
            Details = issues,
        };
    }

    private static FailureDetail Detail(ValidationIssue issue) => new(issue.Code, issue.Path, issue.Message);

    private sealed record PreparedBlueprint(string Document, ProjectSchema? Schema, IReadOnlyList<ValidationIssue> Issues);

    /// <param name="TemplateColumn">寫進專案那一欄的值：藍圖檔是 custom、複製是來源專案的那一欄。</param>
    /// <param name="Missing">複製的來源找不到。</param>
    private sealed record LoadedSource(
        ProjectBlueprint? Blueprint, string? TemplateColumn, FailureDetail? Missing, IReadOnlyList<FailureDetail> Issues);

    private sealed record ResolvedProject(
        string Key, string Name, string? Description, string Document, ProjectSchema Schema, string TemplateColumn, ExampleSet Examples);
}
