using Kumi.Abstractions;
using Kumi.Knowledge;

namespace Kumi.Api.Endpoints;

/// <summary>沒送 name 和送空白一樣，由知識庫回 site.name_required，網頁只要認一種錯誤。</summary>
internal sealed record NewSiteRequest(string? Name = null, string? Url = null, string? Description = null)
{
    public NewSite ToNew() => new(Name ?? string.Empty, Url, Description);
}

/// <summary>
/// 局部修改：沒寫的不改，寫 null 是清掉（name 給 null 是 site.name_required）。
/// 用 <see cref="Optional{T}"/> 分辨沒給與 null；不認得的屬性由 JsonBody 一律擋成 422。
/// </summary>
internal sealed record PatchSiteRequest
{
    public Optional<string> Name { get; init; }

    public Optional<string?> Url { get; init; }

    public Optional<string?> Description { get; init; }

    /// <summary>和 description 一起給時檢查：開始編輯時拿到的 descriptionRevision。沒給是不檢查。</summary>
    public long? ExpectedDescriptionRevision { get; init; }

    public SitePatch ToPatch() => new()
    {
        Name = Name,
        Url = Url,
        Description = Description,
        ExpectedDescriptionRevision = ExpectedDescriptionRevision,
    };
}

/// <summary>沒送 projectKey 和送了不存在的代號一樣（422 knowledge.project_not_found，路徑 projectKey）。</summary>
internal sealed record SiteProjectLinkRequest(string? ProjectKey = null);

/// <summary>沒送 itemKey 和送了不存在的項目一樣（422 site.item_not_found，路徑 itemKey）。</summary>
internal sealed record SiteItemLinkRequest(string? ItemKey = null);
