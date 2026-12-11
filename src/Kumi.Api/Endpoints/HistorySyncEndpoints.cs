using Microsoft.AspNetCore.Mvc;
using Kumi.Abstractions;
using Kumi.Api.Json;
using Kumi.Api.RateLimiting;
using Kumi.Api.Responses;
using Kumi.Api.Security;
using Kumi.Identity;
using Kumi.Work;

namespace Kumi.Api.Endpoints;

/// <summary>
/// 歷史匯入的同步（來源上之後改了、刪了的）。規則在工作引擎（<see cref="IHistorySyncService"/>），
/// 這裡只負責請求的形狀與回應的格式；權限與封存的檢查和歷史匯入同一份（<see cref="ImportAccessGate"/>）。
/// </summary>
internal static class HistorySyncEndpoints
{
    public static RouteGroupBuilder MapHistorySyncEndpoints(this RouteGroupBuilder v1)
    {
        MapSync(v1, "item-updates", "SyncHistoryItemUpdates", SyncItemUpdatesAsync);
        MapSync(v1, "item-deletions", "SyncHistoryItemDeletions", SyncItemDeletionsAsync);
        MapSync(v1, "comment-edits", "SyncHistoryCommentEdits", SyncCommentEditsAsync);
        MapSync(v1, "comment-deletions", "SyncHistoryCommentDeletions", SyncCommentDeletionsAsync);
        return v1;
    }

    private static void MapSync(RouteGroupBuilder v1, string path, string name, Delegate handler) =>
        v1.MapPost($"/projects/{{projectKey}}/history/{path}", handler)
            .WithName(name)
            .RequireTokenScope(AccessTokenScope.ItemsWrite)
            .RequireRateLimiting(ApiRateLimiting.ImportPolicy)
            .WithJsonBodyLimit(ApiLimits.MaxImportBodyBytes);

    private static Task<IResult> SyncItemUpdatesAsync(
        string projectKey, HttpContext context, [FromServices] IHistorySyncService sync, CancellationToken cancellationToken) =>
        RunAsync<HistoryItemUpdatesRequest, HistoryItemUpdatesResult>(
            projectKey, context, request => actor => sync.UpdateItemsAsync(actor, projectKey, request.ToUpdates(), cancellationToken),
            HistoryItemUpdatesData.From);

    private static Task<IResult> SyncItemDeletionsAsync(
        string projectKey, HttpContext context, [FromServices] IHistorySyncService sync, CancellationToken cancellationToken) =>
        RunAsync<HistoryDeletionsRequest, HistoryDeletionsResult>(
            projectKey, context, request => actor => sync.DeleteItemsAsync(actor, projectKey, request.ToDeletions(), cancellationToken),
            HistoryDeletionsData.From);

    private static Task<IResult> SyncCommentEditsAsync(
        string projectKey, HttpContext context, [FromServices] IHistorySyncService sync, CancellationToken cancellationToken) =>
        RunAsync<HistoryCommentEditsRequest, HistoryCommentEditsResult>(
            projectKey, context, request => actor => sync.EditCommentsAsync(actor, projectKey, request.ToEdits(), cancellationToken),
            HistoryCommentEditsData.From);

    private static Task<IResult> SyncCommentDeletionsAsync(
        string projectKey, HttpContext context, [FromServices] IHistorySyncService sync, CancellationToken cancellationToken) =>
        RunAsync<HistoryDeletionsRequest, HistoryDeletionsResult>(
            projectKey, context, request => actor => sync.DeleteCommentsAsync(actor, projectKey, request.ToDeletions(), cancellationToken),
            HistoryDeletionsData.From);

    /// <summary>四個端點同一套流程：閘門、讀內文、呼叫模組、轉成回應。</summary>
    private static async Task<IResult> RunAsync<TRequest, TResult>(
        string projectKey,
        HttpContext context,
        Func<TRequest, Func<Actor, Task<Result<TResult>>>> bind,
        Func<TResult, object> toData)
        where TRequest : class
    {
        if (await ImportAccessGate.CheckAsync(context, projectKey, WorkPermissions.ProjectManage, rejectArchived: false) is { } denied)
        {
            return denied;
        }

        var body = (await JsonBody<TRequest>.BindAsync(context))!;
        var principal = context.User;
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return ItemRequestPaths.UseModuleNames(bodyFailure).ToResult();
        }

        var result = await bind(request)(SessionPrincipal.Read(principal).ToActor());
        return result.Failure is { } failure ? EndpointResults.Fail(failure) : EndpointResults.Ok(toData(result.Value));
    }
}
