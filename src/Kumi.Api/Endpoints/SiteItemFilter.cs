using Kumi.Abstractions;
using Kumi.Knowledge;
using Kumi.Work;

namespace Kumi.Api.Endpoints;

/// <summary>
/// 項目清單的 <c>site=</c> 條件（internal/HANDOFF-sites-2.md）：向知識庫模組換成這個網站連的項目編號，交給工作引擎和其他條件取交集。
/// 看得到哪些項目照舊由工作引擎的 ItemScope 決定，所以連到看不到的項目不會因此露出來。
/// </summary>
internal static class SiteItemFilter
{
    public static async Task<Result<WorkItemQuery>> ApplyAsync(
        WorkItemQuery query, IQueryCollection parameters, Actor actor, ISiteService sites, CancellationToken cancellationToken)
    {
        var site = ItemQueryParser.ParseSite(parameters);
        if (site.Problem is not null)
        {
            return QueryParameters.FailureOf(site.Problem)!;
        }

        if (site.Value is not { } number)
        {
            return query;
        }

        var linked = await sites.LinkedItemIdsAsync(actor, number, cancellationToken);
        if (linked.Failure is not null)
        {
            // 看不到的網站（不存在、別的組織、訪客）不分原因，舊網址指到它時畫面把條件拿掉。
            return QueryParameters.FailureOf(new FailureDetail(WorkErrorCodes.QueryInvalid, "site", "找不到這個網站。"))!;
        }

        return query with { ItemIds = linked.Value };
    }
}
