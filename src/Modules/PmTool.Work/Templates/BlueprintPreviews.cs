using PmTool.Blueprint.Model;

namespace PmTool.Work.Templates;

/// <summary>藍圖的預覽形狀（流程、上層關係、欄位）。模板的摘要與藍圖檔、複製專案的預覽共用這一份，網頁用同一個元件畫。</summary>
internal static class BlueprintPreviews
{
    public static BlueprintPreview Of(ProjectBlueprint blueprint) => new(
        blueprint.Metadata.Name, blueprint.Metadata.Description, Workflows(blueprint), Parents(blueprint), FieldNames(blueprint));

    // 沒有類型在用的流程不會出現在專案裡，預覽也就不列。
    public static List<TemplateWorkflowPreview> Workflows(ProjectBlueprint blueprint) =>
        [.. blueprint.Workflows
            .Select(w => new TemplateWorkflowPreview(
                w.Name,
                [.. blueprint.ItemTypes.Where(t => t.Workflow == w.Key).Select(t => t.Name)],
                [.. w.States.Where(s => s.Category != StateCategory.Canceled).Select(s => s.Name)],
                [.. w.States.Where(s => s.Category == StateCategory.Canceled).Select(s => s.Name)])
            {
                StateCategories = [.. w.States.Where(s => s.Category != StateCategory.Canceled).Select(s => s.Category)],
            })
            .Where(p => p.ItemTypeNames.Count > 0)];

    public static List<TemplateParentPreview> Parents(ProjectBlueprint blueprint)
    {
        var names = blueprint.ItemTypes.ToDictionary(t => t.Key, t => t.Name, StringComparer.Ordinal);
        return [.. blueprint.ItemTypes
            .Where(t => t.Parents.Count > 0)
            .Select(t => new TemplateParentPreview(t.Name, [.. t.Parents.Select(key => names[key])]))];
    }

    public static List<string> FieldNames(ProjectBlueprint blueprint) => [.. blueprint.Fields.Select(f => f.Name)];
}
