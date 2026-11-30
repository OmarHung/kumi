using System.Text.Json.Nodes;
using PmTool.Blueprint.Model;

namespace PmTool.Blueprint;

/// <summary>
/// 讀進來的藍圖檔。通過時 <see cref="Blueprint"/> 有值；<see cref="Migrations"/> 與 <see cref="Summary"/> 只有匯出檔（變更集文件）才可能有。
/// </summary>
/// <param name="Report">問題的路徑指向檔案本身：匯出檔的藍圖在 /blueprint 底下，單純的藍圖在根。</param>
public sealed record ImportedBlueprint(
    ValidationReport Report, ProjectBlueprint? Blueprint, MigrationHints? Migrations, string? Summary)
{
    public bool IsValid => Report.IsValid && Blueprint is not null;
}

/// <summary>
/// 匯入藍圖檔的唯一讀法：同時收「單純的藍圖」（apiVersion 開頭）與匯出檔（<see cref="BlueprintExport"/> 寫出的 baseVersion 加 blueprint）。
/// 匯出檔的 baseVersion 只對原本的專案有意義，匯入時不用它；開新專案與匯進既有專案（以目前的版本為基準）都走這裡。純邏輯，不碰資料庫與網路。
/// </summary>
public static class BlueprintImport
{
    public static ImportedBlueprint Read(IBlueprintValidator validator, string? documentText, DocumentFormat format)
    {
        ArgumentNullException.ThrowIfNull(validator);
        if (!IsExportFile(documentText, format))
        {
            var bare = validator.ValidateBlueprint(documentText, format);
            return new ImportedBlueprint(bare.Report, bare.Blueprint, null, null);
        }

        var wrapped = validator.ValidateChangeSet(documentText, format);
        return new ImportedBlueprint(wrapped.Report, wrapped.ChangeSet?.Blueprint, wrapped.ChangeSet?.Migrations, wrapped.ChangeSet?.Summary);
    }

    // 讀不懂的文件交給藍圖的驗證器報問題：大多數人匯入的是單純的藍圖，錯誤的路徑照藍圖算比較看得懂。
    private static bool IsExportFile(string? documentText, DocumentFormat format) =>
        BlueprintDocumentParser.Parse(documentText, format) is { Succeeded: true, Root: JsonObject root }
        && !root.ContainsKey("apiVersion")
        && (root.ContainsKey("baseVersion") || root.ContainsKey("blueprint"));
}
