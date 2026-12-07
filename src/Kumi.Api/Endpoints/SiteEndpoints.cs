using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Kumi.Abstractions;
using Kumi.Api.Json;
using Kumi.Api.Security;
using Kumi.Identity;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Api.Endpoints;

/// <summary>
/// 網站清單（internal/HANDOFF-sites.md、HANDOFF-sites-2.md）。讀取是 <c>items:read</c>、寫入是 <c>items:write</c>（kumi 的 <c>site</c> 指令用）：
/// 網站是維運的日常資料，和項目同一層，不是專案的設定。範圍只是上限，能不能做照舊由知識庫模組依組織角色與專案權限判斷；
/// 本機代理的權杖（<c>agent:run</c>）不能和 <c>items:write</c> 並存，代理只能經 MCP 提建議。
/// 權限與規則都在知識庫模組，這裡只讀請求、換成回應的形狀。
/// </summary>
internal static class SiteEndpoints
{
    public static RouteGroupBuilder MapSiteEndpoints(this RouteGroupBuilder v1)
    {
        var sites = v1.MapGroup("/sites");
        sites.MapGet("", ListAsync).WithName("ListSites").RequireTokenScope(AccessTokenScope.ItemsRead);
        sites.MapPost("", CreateAsync).WithName("CreateSite").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapGet("/{number:long}", GetAsync).WithName("GetSite").RequireTokenScope(AccessTokenScope.ItemsRead);
        sites.MapPatch("/{number:long}", UpdateAsync).WithName("UpdateSite").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapPost("/{number:long}/archive", ArchiveAsync).WithName("ArchiveSite").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapPost("/{number:long}/unarchive", UnarchiveAsync).WithName("UnarchiveSite").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapPost("/{number:long}/projects", LinkProjectAsync).WithName("LinkSiteProject").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapDelete("/{number:long}/projects/{projectKey}", UnlinkProjectAsync).WithName("UnlinkSiteProject").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapPost("/{number:long}/items", LinkItemAsync).WithName("LinkSiteItem").RequireTokenScope(AccessTokenScope.ItemsWrite);
        sites.MapDelete("/{number:long}/items/{itemKey}", UnlinkItemAsync).WithName("UnlinkSiteItem").RequireTokenScope(AccessTokenScope.ItemsWrite);
        v1.MapGet("/projects/{projectKey}/sites", ListForProjectAsync).WithName("ListProjectSites").RequireTokenScope(AccessTokenScope.ItemsRead);
        v1.MapGet("/projects/{projectKey}/item-sites", ListItemSitesAsync).WithName("ListProjectItemSites").RequireTokenScope(AccessTokenScope.ItemsRead);
        v1.MapGet("/items/{itemKey}/sites", ListForItemAsync).WithName("ListItemSites").RequireTokenScope(AccessTokenScope.ItemsRead);
        return v1;
    }

    private static async Task<IResult> ListAsync(
        HttpRequest request,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        var query = ParseQuery(request.Query);
        if (query.Failure is { } invalid)
        {
            return EndpointResults.Fail(invalid);
        }

        var actor = SessionPrincipal.Read(principal).ToActor();
        var result = await sites.ListAsync(actor, query.Value, cancellationToken);
        return await EndpointResults.OkOrFailAsync(result, async entries =>
        {
            var names = await PeopleNames.LookupAsync(people, actor.OrganizationId, entries.Select(e => e.Site.UpdatedBy), cancellationToken);
            return EndpointResults.Ok(entries.Select(entry => SiteListEntryData.From(entry, names)).ToArray());
        });
    }

    private static async Task<IResult> CreateAsync(
        JsonBody<NewSiteRequest> body,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        var actor = SessionPrincipal.Read(principal).ToActor();
        var result = await sites.CreateAsync(actor, request.ToNew(), cancellationToken);
        return await EndpointResults.OkOrFailAsync(
            result,
            async detail => EndpointResults.Created(
                $"/v1/sites/{detail.Site.Number}", await SiteData.FromAsync(detail, people, actor.OrganizationId, cancellationToken)));
    }

    private static async Task<IResult> GetAsync(
        long number,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return await OkAsync(await sites.GetAsync(actor, number, cancellationToken), people, actor, cancellationToken);
    }

    private static async Task<IResult> UpdateAsync(
        long number,
        JsonBody<PatchSiteRequest> body,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        var actor = SessionPrincipal.Read(principal).ToActor();
        return await OkAsync(await sites.UpdateAsync(actor, number, request.ToPatch(), cancellationToken), people, actor, cancellationToken);
    }

    private static async Task<IResult> ArchiveAsync(
        long number,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return await OkAsync(await sites.SetArchivedAsync(actor, number, true, cancellationToken), people, actor, cancellationToken);
    }

    private static async Task<IResult> UnarchiveAsync(
        long number,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return await OkAsync(await sites.SetArchivedAsync(actor, number, false, cancellationToken), people, actor, cancellationToken);
    }

    private static async Task<IResult> LinkProjectAsync(
        long number,
        JsonBody<SiteProjectLinkRequest> body,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        var actor = SessionPrincipal.Read(principal).ToActor();
        var result = await sites.LinkProjectAsync(actor, number, request.ProjectKey ?? string.Empty, cancellationToken);
        return await OkAsync(result, people, actor, cancellationToken);
    }

    private static async Task<IResult> UnlinkProjectAsync(
        long number,
        string projectKey,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return await OkAsync(await sites.UnlinkProjectAsync(actor, number, projectKey, cancellationToken), people, actor, cancellationToken);
    }

    private static async Task<IResult> LinkItemAsync(
        long number,
        JsonBody<SiteItemLinkRequest> body,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        if (!body.TryGetValue(out var request, out var bodyFailure))
        {
            return bodyFailure.ToResult();
        }

        var actor = SessionPrincipal.Read(principal).ToActor();
        var result = await sites.LinkItemAsync(actor, number, request.ItemKey ?? string.Empty, cancellationToken);
        return await OkAsync(result, people, actor, cancellationToken);
    }

    private static async Task<IResult> UnlinkItemAsync(
        long number,
        string itemKey,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        [FromServices] IPeopleDirectory people,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return await OkAsync(await sites.UnlinkItemAsync(actor, number, itemKey, cancellationToken), people, actor, cancellationToken);
    }

    private static async Task<IResult> ListForProjectAsync(
        string projectKey,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return RefsOf(await sites.ListForProjectAsync(actor, projectKey, cancellationToken));
    }

    private static async Task<IResult> ListForItemAsync(
        string itemKey,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        return RefsOf(await sites.ListForItemAsync(actor, itemKey, cancellationToken));
    }

    /// <summary>項目表格的「網站」欄：一個專案一次問完。</summary>
    private static async Task<IResult> ListItemSitesAsync(
        string projectKey,
        ClaimsPrincipal principal,
        [FromServices] ISiteService sites,
        CancellationToken cancellationToken)
    {
        var actor = SessionPrincipal.Read(principal).ToActor();
        var result = await sites.ListForProjectItemsAsync(actor, projectKey, cancellationToken);
        return result.Failure is { } failure
            ? EndpointResults.Fail(failure)
            : EndpointResults.Ok(result.Value.Select(ItemSitesData.From).ToArray());
    }

    private static IResult RefsOf(Result<IReadOnlyList<SiteSummary>> result) =>
        result.Failure is { } failure ? EndpointResults.Fail(failure) : EndpointResults.Ok(result.Value.Select(SiteRefData.From).ToArray());

    private static async Task<IResult> OkAsync(
        Result<SiteDetail> result, IPeopleDirectory people, Actor actor, CancellationToken cancellationToken) =>
        await EndpointResults.OkOrFailAsync(
            result,
            async detail => EndpointResults.Ok(await SiteData.FromAsync(detail, people, actor.OrganizationId, cancellationToken)));

    /// <summary>q、archived、limit 的問題一次回齊；文字的長度與字元、limit 的範圍由知識庫檢查。</summary>
    private static (SiteQuery Value, Failure? Failure) ParseQuery(IQueryCollection query)
    {
        var text = QueryParameters.Single(query, "q");
        var limit = QueryParameters.LimitOf(query, SiteRules.MaxListLimit);
        var archived = QueryParameters.Single(query, "archived").Then(ParseArchived);
        var failure = QueryParameters.FailureOf(text.Problem, archived.Problem, limit.Problem);
        return (new SiteQuery(text.Value, archived.Value, limit.Value), failure);
    }

    /// <summary>只收 1、true、0、false；其他一律 422，不猜使用者的意思。</summary>
    private static Parsed<bool> ParseArchived(string? value) => value switch
    {
        null => new Parsed<bool>(false),
        "1" or "true" => new Parsed<bool>(true),
        "0" or "false" => new Parsed<bool>(false),
        _ => Parsed<bool>.Invalid(false, "archived", "archived 只能是 1、true、0 或 false。"),
    };
}
