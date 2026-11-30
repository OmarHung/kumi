using PmTool.Blueprint;
using PmTool.Blueprint.Model;

namespace PmTool.Work.Tests;

/// <summary>測試用的藍圖檔：單純的藍圖與 kumi 匯出的檔案（baseVersion 加 blueprint），和用戶端送來的原文同一個形狀。</summary>
internal static class BlueprintFiles
{
    public static BlueprintDocument Bare(ProjectBlueprint blueprint) => new(BlueprintSerializer.ToJson(blueprint), DocumentFormat.Json);

    /// <param name="projectKey">寫在 YAML 第一行 # project: 的代號。</param>
    public static BlueprintDocument Export(
        string projectKey, long baseVersion, ProjectBlueprint blueprint, DocumentFormat format = DocumentFormat.Yaml) =>
        new(BlueprintExport.Render(projectKey, baseVersion, BlueprintSerializer.ToElement(blueprint), format), format);

    /// <summary>專案目前的藍圖，用管理員讀（完整版）。</summary>
    public static async Task<ProjectBlueprint> BlueprintOfAsync(Scenario scenario, string projectKey) =>
        (await ChangeSetDrafts.CurrentAsync(scenario, projectKey)).Blueprint;

    public static BlueprintDocument WithByteOrderMark(BlueprintDocument document) => document with { Text = "﻿" + document.Text };
}
