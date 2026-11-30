using PmTool.Abstractions;
using PmTool.Work.Access;
using PmTool.Work.Common;
using PmTool.Work.Templates;
using static PmTool.Work.Common.TextRules;

namespace PmTool.Work.Projects;

/// <summary>開專案前檢查代號、名稱、模板。名稱去掉頭尾空白後才檢查與儲存。</summary>
internal static class NewProjectRules
{
    public const string KeyPath = "key";
    public const string NamePath = "name";
    public const string TemplatePath = "template";
    public const string DescriptionPath = "description";

    public const string SourcePath = "source";
    public const string BlueprintPath = "blueprint";
    public const string CopyFromPath = "copyFrom";

    /// <summary>
    /// 代號、名稱、說明與藍圖來源的形狀（三選一、模板存在）一次檢查完，問題都留在 <see cref="ProjectIntake.Problems"/>：
    /// 藍圖檔與來源專案的內容要讀資料才查得了，由呼叫端接著做，再和這裡的問題一起回齊。
    /// </summary>
    public static ProjectIntake Check(NewProject project, TemplateCatalog templates)
    {
        var name = project.Name?.Trim() ?? string.Empty;
        var source = SourceOf(project);
        var template = source.Kind == ProjectSource.Template ? templates.Find(project.Template!) : null;
        var description = ProjectDescriptionChecks.Check(project.Description, DescriptionPath);
        var problems = new[]
            {
                KeyProblem(project.Key),
                NameProblem(name),
                source.Problem ?? (source.Kind == ProjectSource.Template ? TemplateProblem(project.Template, template) : null),
            }
            .OfType<FailureDetail>()
            .Concat(description.Failure?.Details ?? [])
            .ToArray();
        return new ProjectIntake(project.Key, name, description.Failure is null ? description.Value : null, source.Kind, template, problems);
    }

    /// <summary>預覽用：藍圖檔與複製專案剛好給一個，沒給或兩個都給的問題和開專案一樣。</summary>
    public static FailureDetail? PreviewSourceProblem(BlueprintDocument? document, string? copyFrom) =>
        SourceProblemOf((document is null ? 0 : 1) + (copyFrom is null ? 0 : 1));

    private static (ProjectSource? Kind, FailureDetail? Problem) SourceOf(NewProject project)
    {
        var given = new[]
        {
            (project.Template is null ? null : (ProjectSource?)ProjectSource.Template),
            project.Blueprint is null ? null : ProjectSource.Blueprint,
            project.CopyFrom is null ? null : ProjectSource.Copy,
        }.OfType<ProjectSource>().ToArray();
        return (given.Length == 1 ? given[0] : null, SourceProblemOf(given.Length));
    }

    private static FailureDetail? SourceProblemOf(int given) => given switch
    {
        1 => null,
        0 => new FailureDetail(WorkErrorCodes.ProjectSourceRequired, SourcePath, "請選一個藍圖的來源：模板、藍圖檔，或複製既有的專案。"),
        _ => new FailureDetail(WorkErrorCodes.ProjectSourceConflict, SourcePath, "藍圖的來源只能選一個：模板、藍圖檔、複製既有的專案三選一。"),
    };

    /// <summary>改名用：和建立時同一套名稱規則，回去掉頭尾空白的名稱。</summary>
    public static Result<string> CheckName(string? name)
    {
        var trimmed = name?.Trim() ?? string.Empty;
        return NameProblem(trimmed) is { } problem ? WorkFailures.Invalid([problem]) : trimmed;
    }

    private static FailureDetail? KeyProblem(string? key) => ProjectKeys.IsValid(key)
        ? null
        : new FailureDetail(
            WorkErrorCodes.ProjectKeyInvalid,
            KeyPath,
            $"專案代號{Quote(key)}不合格式：要以大寫英文字母開頭，只能有大寫字母與數字，長度 2 到 10 個字元，例如 WEB。");

    private static FailureDetail? NameProblem(string name)
    {
        if (name.Length == 0)
        {
            return new FailureDetail(WorkErrorCodes.ProjectNameRequired, NamePath, "請填專案名稱。");
        }

        if (name.Length > WorkRules.MaxProjectNameLength)
        {
            return new FailureDetail(
                WorkErrorCodes.ProjectNameTooLong,
                NamePath,
                $"專案名稱最多 {WorkRules.MaxProjectNameLength} 個字，現在有 {name.Length} 個字。");
        }

        // 合約沒有「名稱含有不能用的字元」的代碼；這種名稱等於沒有可用的名稱，所以歸在 name_required。
        return HasForbiddenCharacters(name, allowLineBreaks: false)
            ? new FailureDetail(WorkErrorCodes.ProjectNameRequired, NamePath, "專案名稱不能有換行、控制字元或無效的字元。")
            : null;
    }

    private static FailureDetail? TemplateProblem(string? key, WorkTemplate? template) => template is not null
        ? null
        : new FailureDetail(WorkErrorCodes.TemplateNotFound, TemplatePath, $"沒有{Quote(key)}這個模板。");
}

internal enum ProjectSource
{
    Template,
    Blueprint,
    Copy,
}

/// <param name="Name">去掉頭尾空白的名稱。</param>
/// <param name="Description">檢查過的專案說明；沒有要寫是 null。</param>
/// <param name="Source">藍圖的來源；沒給或給了不只一個是 null（問題在 <paramref name="Problems"/>）。</param>
/// <param name="Template">來源是模板而且找得到時的模板。</param>
internal sealed record ProjectIntake(
    string Key, string Name, string? Description, ProjectSource? Source, WorkTemplate? Template, IReadOnlyList<FailureDetail> Problems);
