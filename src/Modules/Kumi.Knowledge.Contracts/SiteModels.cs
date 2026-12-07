using Kumi.Abstractions;

namespace Kumi.Knowledge;

/// <summary>
/// 網站（internal/HANDOFF-sites.md）：每個網站一頁，網址、部署環境、主機這類資料寫在一份 Markdown（和專案說明同一套說明格式）。
/// 網站屬於組織、不屬於任何專案：案子結束了網站照樣在跑，同一個網站的二期、三期與維運的項目都連到同一頁。
/// 看得到、能寫的人和組織空間一樣：組織的擁有者、管理員、一般成員；訪客與已經不在組織的人看不到（當作不存在）。
/// </summary>
/// <param name="Number">組織裡的流水號（1 起），網址用它（/sites/12）；建立後不變。</param>
/// <param name="Url">主要的網址（http 或 https 的絕對網址）；沒有是 null。其他環境的網址寫在說明裡。</param>
/// <param name="ArchivedAt">封存的時刻（網站下線了）；沒封存是 null。封存的網站只能看、取消連結與取消封存。</param>
/// <param name="UpdatedAt">名稱、網址、說明或封存最後一次改的時刻。連結專案與項目不算。</param>
public sealed record SiteSummary(
    Guid Id,
    long Number,
    string Name,
    string? Url,
    DateTimeOffset? ArchivedAt,
    DateTimeOffset CreatedAt,
    Guid CreatedBy,
    DateTimeOffset UpdatedAt,
    Guid UpdatedBy);

/// <summary>清單的一列：網站與它連結的專案（只列呼叫者看得到的專案）。</summary>
public sealed record SiteListEntry(SiteSummary Site, IReadOnlyList<SiteProjectRef> Projects)
{
    /// <summary>
    /// 搜尋只在說明比對到（名稱、網址都沒比對到）時，說明裡比對到的那一行（去掉行首的 Markdown 符號、以比對到的字為中心截到
    /// <see cref="TextSnippet.MaxLength"/> 字，被截的一邊加「…」）；其他情形是 null。規則和專案搜尋的摘錄同一份。
    /// </summary>
    public string? Snippet { get; init; }
}

/// <summary>項目表格的「網站」欄：一個項目與它連的網站（含封存的，依名稱）。</summary>
public sealed record ItemSites(string ItemKey, IReadOnlyList<SiteSummary> Sites);

/// <summary>連結的專案（讀的當下的代號與名稱）。</summary>
public sealed record SiteProjectRef(string Key, string Name, bool IsArchived);

/// <summary>
/// 一個網站的全部：說明、連結的專案與項目。專案與項目只列呼叫者看得到的（項目照 ItemScope，已刪除的不列）。
/// </summary>
/// <param name="Description">Markdown；沒寫過或清掉了是 null。</param>
/// <param name="DescriptionRevision">說明的版本：0 是沒寫過，之後每次說明真的改了就加 1（名稱、網址的修改不加）。改說明時帶著它檢查衝突。</param>
/// <param name="DescriptionUpdatedAt">說明最後一次改的時刻；沒寫過是 null。</param>
/// <param name="Items">最近更新的 <see cref="SiteRules.ItemsShown"/> 個（依項目的更新時刻由新到舊，再依編號）。</param>
/// <param name="ItemCount">呼叫者看得到的連結項目一共幾個（可能比 <see cref="Items"/> 多）。</param>
public sealed record SiteDetail(
    SiteSummary Site,
    string? Description,
    long DescriptionRevision,
    DateTimeOffset? DescriptionUpdatedAt,
    Guid? DescriptionUpdatedBy,
    IReadOnlyList<SiteProjectLink> Projects,
    IReadOnlyList<SiteItemLink> Items,
    int ItemCount);

/// <summary>網站頁上的一個專案。</summary>
/// <param name="CanUnlink">呼叫者在這個專案有 project.manage（組織管理員一定有）：取消連結要它。</param>
public sealed record SiteProjectLink(string Key, string Name, bool IsArchived, bool CanUnlink);

/// <summary>網站頁上的一個項目（讀的當下的標題與狀態）。</summary>
/// <param name="State">狀態的 key。</param>
/// <param name="StateName">狀態的名稱（藍圖裡的）；藍圖已經沒有這個狀態時是 key。</param>
/// <param name="StateCategory">狀態類別（snake_case：backlog、not_started、in_progress、done、canceled）。</param>
/// <param name="CanUnlink">呼叫者在這個項目的專案有 item.update（專案封存時沒有）：取消連結要它。</param>
public sealed record SiteItemLink(
    string Key,
    string ProjectKey,
    string Title,
    string State,
    string StateName,
    string StateCategory,
    Guid? AssigneeId,
    DateTimeOffset UpdatedAt,
    bool CanUnlink);

/// <summary>清單的條件。</summary>
/// <param name="Search">名稱、網址或說明包含這段文字（不分大小寫）；null 或空白是不限。去掉頭尾空白後最多 <see cref="SiteRules.MaxSearchLength"/> 個字。</param>
/// <param name="IncludeArchived">也列封存的（排在沒封存的後面）。</param>
/// <param name="Limit">最多幾個，1 到 <see cref="SiteRules.MaxListLimit"/>。</param>
public sealed record SiteQuery(string? Search = null, bool IncludeArchived = false, int Limit = SiteRules.MaxListLimit);

/// <param name="Name">去掉頭尾空白後 1 到 <see cref="SiteRules.MaxNameLength"/> 個字。</param>
/// <param name="Url">null 或空白是沒有。</param>
/// <param name="Description">null 或整段空白是沒有；其他照原樣存（換行與縮排都保留）。</param>
public sealed record NewSite(string Name, string? Url, string? Description);

/// <summary>
/// 局部修改：只改有給的。Url 與 Description 給 null 或空白是清掉。
/// <see cref="ExpectedDescriptionRevision"/> 只在有給 Description 時看：和現在的 <see cref="SiteDetail.DescriptionRevision"/> 不同就整個不改。null 是不檢查。
/// </summary>
public sealed record SitePatch
{
    public Optional<string> Name { get; init; }

    public Optional<string?> Url { get; init; }

    public Optional<string?> Description { get; init; }

    public long? ExpectedDescriptionRevision { get; init; }
}

public static class SiteRules
{
    public const int MaxNameLength = 100;

    /// <summary>網址的上限，和瀏覽器實際收得下的長度差不多。</summary>
    public const int MaxUrlLength = 2_048;

    /// <summary>說明的上限，和專案說明一樣。</summary>
    public const int MaxDescriptionLength = 50_000;

    /// <summary>一個組織最多幾個網站（含封存的）。清單一次全部讀出來，數量要有上限。</summary>
    public const int MaxSitesPerOrganization = 1_000;

    public const int MaxListLimit = 1_000;

    public const int MaxSearchLength = 100;

    /// <summary>一個項目最多連幾個網站。</summary>
    public const int MaxSitesPerItem = 10;

    /// <summary>一個專案最多連幾個網站。</summary>
    public const int MaxSitesPerProject = 20;

    /// <summary>一個網站最多連幾個專案。</summary>
    public const int MaxProjectsPerSite = 100;

    /// <summary>一個網站最多連幾個項目（維運的項目會一年一年累積）。</summary>
    public const int MaxItemsPerSite = 5_000;

    /// <summary>網站頁上列出最近更新的幾個項目。</summary>
    public const int ItemsShown = 50;
}
