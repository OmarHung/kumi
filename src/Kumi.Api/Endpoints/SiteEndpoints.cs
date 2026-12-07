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
/// 網站清單（internal/HANDOFF-sites.md）。全部只能用 Cookie：不宣告 <c>RequireTokenScope</c>，權杖一律 403（CLI 與 MCP 留到第二段）。
/// 權限與規則都在知識庫模組，這裡只讀請求、換成回應的形狀。
/// </summary>
internal static class SiteEndpoints
{
    public static RouteGroupBuilder MapSiteEndpoints(this RouteGroupBuilder v1)
    {
        var sites = v1.MapGroup("/sites");
        sites.MapGet("", ListAsync).WithName("ListSites");
        sites.MapPost("", CreateAsync).WithName("CreateSite");
        sites.MapGet("/{number:long}", GetAsync).WithName("GetSite");
        sites.MapPatch("/{number:long}", UpdateAsync).WithName("UpdateSite");
        sites.MapPost("/{number:long}/archive", ArchiveAsync).WithName("ArchiveSite");
        sites.MapPost("/{number:long}/unarchive", UnarchiveAsync).WithName("UnarchiveSite");
        sites.MapPost("/{number:long}/projects", LinkProjectAsync).WithName("LinkSiteProject");
        sites.MapDelete("/{number:long}/projects/{projectKey}", UnlinkProjectAsync).WithName("UnlinkSiteProject");
        sites.MapPost("/{number:long}/items", LinkItemAsync).WithName("LinkSiteItem");
        sites.MapDelete("/{number:long}/items/{itemKey}", UnlinkItemAsync).WithName("UnlinkSiteItem");
        v1.MapGet("/projects/{projectKey}/sites", ListForProjectAsync).WithName("ListProjectSites");
        v1.MapGet("/items/{itemKey}/sites", ListForItemAsync).WithName("ListItemSites");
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
