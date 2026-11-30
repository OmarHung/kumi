using System.Diagnostics.CodeAnalysis;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using PmTool.Abstractions;
using PmTool.Api.Json;
using PmTool.Api.Security;
using PmTool.Identity;
using PmTool.Blueprint;
using PmTool.Work;

namespace PmTool.Api.Endpoints;

/// <summary>網頁與 CLI 送來的藍圖檔原文。format 是 yaml 或 json，其他值回 422。</summary>
internal sealed record BlueprintFileData(string Text, string Format)
{
    /// <returns>沒給檔案時 <paramref name="document"/> 是 null、照樣成功；格式不認得時 false，failure 是 422。</returns>
    public static bool TryConvert(
        BlueprintFileData? file, string path, out BlueprintDocument? document, [NotNullWhen(false)] out Failure? failure)
    {
        document = null;
        failure = null;
        if (file is null)
        {
            return true;
        }

        if (!TryParseFormat(file.Format, out var format))
        {
            failure = FormatProblem(path + ".format");
            return false;
        }

        document = new BlueprintDocument(file.Text ?? string.Empty, format);
        return true;
    }

    public static bool TryParseFormat(string? text, out DocumentFormat format)
    {
        format = DocumentFormat.Yaml;
        switch (text)
        {
            case "yaml":
                return true;
            case "json":
                format = DocumentFormat.Json;
                return true;
            default:
                return false;
        }
    }

    public static Failure FormatProblem(string path) =>
        new(FailureKind.Invalid, WorkErrorCodes.QueryInvalid, "格式只能是 yaml 或 json。")
        {
            Details = [new FailureDetail(WorkErrorCodes.QueryInvalid, path, "格式只能是 yaml 或 json。")],
        };
}

internal sealed record BlueprintPreviewRequest(BlueprintFileData? Blueprint = null, string? CopyFrom = null);

/// <summary>每項和 <see cref="TemplateData"/> 的預覽部分同名同形，網頁用同一個元件畫。</summary>
internal sealed record BlueprintPreviewData(
    string Name, string? Description, IReadOnlyList<TemplateWorkflowData> Workflows,
    IReadOnlyList<TemplateParentData> Parents, IReadOnlyList<string> Fields)
{
    public static BlueprintPreviewData From(BlueprintPreview preview) => new(
        preview.Name,
        preview.Description,
        [.. preview.Workflows.Select(w => new TemplateWorkflowData(w.Name, w.ItemTypeNames, w.StateNames, w.StateCategories, w.CanceledStateNames))],
        [.. preview.Parents.Select(p => new TemplateParentData(p.ItemTypeName, p.ParentTypeNames))],
        preview.FieldNames);
}

/// <summary>藍圖檔的預覽（開專案前）與匯出。匯入既有專案在 <see cref="ChangeSetEndpoints"/>。</summary>
internal static class ProjectBlueprintEndpoints
{
    private const string YamlMediaType = "text/yaml; charset=utf-8";
    private const string JsonMediaType = "application/json; charset=utf-8";

    public static RouteGroupBuilder MapProjectBlueprintEndpoints(this RouteGroupBuilder v1)
    {
        v1.MapPost("/projects/blueprint-preview", PreviewAsync)
            .WithName("PreviewProjectBlueprint")
            .RequireTokenScope(AccessTokenScope.BlueprintRead)
            .WithJsonBodyLimit(ApiLimits.MaxBlueprintFileBodyBytes);
        v1.MapGet("/projects/{projectKey}/blueprint/export", ExportAsync)
            .WithName("ExportBlueprint")
            .RequireTokenScope(AccessTokenScope.BlueprintRead);
        return v1;
    }

    private static async Task<IResult> PreviewAsync(
        JsonBody<BlueprintPreviewRequest> body,
        ClaimsPrincipal principal,
        [FromServices] IProjectService projects,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        if (!BlueprintFileData.TryConvert(request.Blueprint, "blueprint", out var document, out var formatFailure))
        {
            return EndpointResults.Fail(formatFailure);
        }

        var result = await projects.PreviewBlueprintAsync(
            SessionPrincipal.Read(principal).ToActor(), document, request.CopyFrom, cancellationToken);
        return result.Failure is { } failure
            ? EndpointResults.Fail(failure)
            : EndpointResults.Ok(BlueprintPreviewData.From(result.Value));
    }

    /// <summary>
    /// 內容和 kumi blueprint export 一模一樣（<see cref="BlueprintExport"/> 一份）。有沒有 blueprint.read 看專案詳情的權限清單：
    /// 沒有讀藍圖的權限時 GetAsync 照樣給藍圖的一部分，所以這裡自己擋；看不到專案由 GetAsync 回 404。
    /// </summary>
    private static async Task<IResult> ExportAsync(
        string projectKey,
        string? format,
        HttpContext context,
        ClaimsPrincipal principal,
        [FromServices] IProjectService projects,
        CancellationToken cancellationToken)
    {
        var parsed = DocumentFormat.Yaml;
        if (format is not null && !BlueprintFileData.TryParseFormat(format, out parsed))
        {
            return EndpointResults.Fail(BlueprintFileData.FormatProblem("format"));
        }

        var result = await projects.GetAsync(SessionPrincipal.Read(principal).ToActor(), projectKey, cancellationToken);
        if (result.Failure is { } failure)
        {
            return EndpointResults.Fail(failure);
        }

        var detail = result.Value;
        if (!detail.MyPermissions.Contains(WorkPermissions.BlueprintRead))
        {
            return EndpointResults.Fail(new Failure(FailureKind.Forbidden, WorkErrorCodes.Forbidden, "你在這個專案沒有查看專案設定的權限。"));
        }

        var extension = parsed == DocumentFormat.Json ? "json" : "yaml";
        var text = BlueprintExport.Render(detail.Project.Key, detail.Project.BlueprintVersion, BlueprintSerializer.ToElement(detail.Blueprint), parsed);
        var fileName = $"{detail.Project.Key}-blueprint-v{detail.Project.BlueprintVersion}.{extension}";
        context.Response.Headers.ContentDisposition = AttachmentDownload.DispositionOf("attachment", fileName);
        context.Response.Headers.XContentTypeOptions = "nosniff";
        // 藍圖是專案的內部設定，登入後才拿得到；不讓瀏覽器或中間的快取留著。
        context.Response.Headers.CacheControl = "no-store";
        return Results.Text(text, parsed == DocumentFormat.Json ? JsonMediaType : YamlMediaType);
    }
}
