using Kumi.Abstractions;

namespace Kumi.Knowledge;

/// <summary>
/// 網站清單（internal/HANDOFF-sites.md）。誰看得到、能做什麼見 <see cref="SiteSummary"/>：組織的角色每次問身分模組（<c>IPeopleDirectory</c>），
/// 專案與項目看不看得到、權限每次問工作引擎（<c>IWorkAccessQueries</c>），不快取。看不到的網站一律當作不存在（<see cref="KnowledgeErrorCodes.SiteNotFound"/>）。
/// 寫入（建立、修改、封存、連結）一律在組織的 advisory lock（<c>sites:{組織}</c>）裡排隊：上限、同名、流水號不會被同時的寫入繞過。
/// 權限先於內容的檢查；內容的問題（422）一次回齊。
/// </summary>
public interface ISiteService
{
    /// <summary>
    /// 看得到的網站：沒封存的在前（<see cref="SiteQuery.IncludeArchived"/> 時封存的接在後面），再依名稱（不分大小寫）、流水號。
    /// 訪客與不在組織的人是空的清單（不是錯誤）。條件不合（搜尋太長、有控制字元、limit 超出範圍）是 422 <see cref="KnowledgeErrorCodes.QueryInvalid"/>。
    /// </summary>
    Task<Result<IReadOnlyList<SiteListEntry>>> ListAsync(Actor actor, SiteQuery query, CancellationToken cancellationToken);

    /// <summary>讀一個網站。不存在、在別的組織、呼叫者是訪客都是 <see cref="KnowledgeErrorCodes.SiteNotFound"/>。</summary>
    Task<Result<SiteDetail>> GetAsync(Actor actor, long number, CancellationToken cancellationToken);

    /// <summary>
    /// 建立網站，回傳新的那一個。訪客與不在組織的人 <see cref="KnowledgeErrorCodes.Forbidden"/>。
    /// 名稱（<see cref="KnowledgeErrorCodes.SiteNameRequired"/>、<see cref="KnowledgeErrorCodes.SiteNameTooLong"/>）、
    /// 網址（<see cref="KnowledgeErrorCodes.SiteUrlInvalid"/>）、說明（<see cref="KnowledgeErrorCodes.SiteDescriptionTooLong"/>、
    /// <see cref="KnowledgeErrorCodes.SiteDescriptionInvalid"/>、<see cref="KnowledgeErrorCodes.SiteDescriptionSecret"/>）的問題一次回齊。
    /// 組織裡已經有同名的（不分大小寫，含封存的）是 409 <see cref="KnowledgeErrorCodes.SiteNameTaken"/>；
    /// 已經有 <see cref="SiteRules.MaxSitesPerOrganization"/> 個是 409 <see cref="KnowledgeErrorCodes.SiteLimitReached"/>。
    /// </summary>
    Task<Result<SiteDetail>> CreateAsync(Actor actor, NewSite site, CancellationToken cancellationToken);

    /// <summary>
    /// 改名稱、網址、說明（只改有給的；和現在一樣的不算改，什麼都沒變時更新的時刻與人不變）。檢查同建立；
    /// 封存的網站是 409 <see cref="KnowledgeErrorCodes.SiteArchived"/>；說明的版本對不上是 409 <see cref="KnowledgeErrorCodes.SiteDescriptionConflict"/>，什麼都不改。
    /// </summary>
    Task<Result<SiteDetail>> UpdateAsync(Actor actor, long number, SitePatch patch, CancellationToken cancellationToken);

    /// <summary>封存或取消封存。已經是那個狀態時什麼都不做（重送不會失敗）。</summary>
    Task<Result<SiteDetail>> SetArchivedAsync(Actor actor, long number, bool archived, CancellationToken cancellationToken);

    /// <summary>
    /// 把專案連到網站。專案要看得到（不然 422 <see cref="KnowledgeErrorCodes.ProjectNotFound"/>，路徑 projectKey），
    /// 呼叫者在那個專案要有 project.manage（封存的專案也有；不然 <see cref="KnowledgeErrorCodes.Forbidden"/>）。
    /// 網站封存了是 <see cref="KnowledgeErrorCodes.SiteArchived"/>。已經連著時什麼都不做。
    /// 專案已經連了 <see cref="SiteRules.MaxSitesPerProject"/> 個、或網站已經連了 <see cref="SiteRules.MaxProjectsPerSite"/> 個專案是 409 <see cref="KnowledgeErrorCodes.SiteLinkLimitReached"/>。
    /// </summary>
    Task<Result<SiteDetail>> LinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken);

    /// <summary>取消專案的連結。權限同連結；封存的網站也可以。本來就沒連著時什麼都不做。</summary>
    Task<Result<SiteDetail>> UnlinkProjectAsync(Actor actor, long number, string projectKey, CancellationToken cancellationToken);

    /// <summary>
    /// 把項目連到網站。項目要看得到、沒刪除（不然 422 <see cref="KnowledgeErrorCodes.SiteItemNotFound"/>，路徑 itemKey），
    /// 呼叫者在項目的專案要有 item.update（專案封存時沒有；不然 <see cref="KnowledgeErrorCodes.Forbidden"/>）。
    /// 網站封存了是 <see cref="KnowledgeErrorCodes.SiteArchived"/>。已經連著時什麼都不做。
    /// 項目已經連了 <see cref="SiteRules.MaxSitesPerItem"/> 個、或網站已經連了 <see cref="SiteRules.MaxItemsPerSite"/> 個項目是 409 <see cref="KnowledgeErrorCodes.SiteLinkLimitReached"/>。
    /// 連結是網站的資料：不寫工作引擎的事件與活動、不改項目的更新時刻。
    /// 項目軟刪除時連結留著（復原時連結跟著回來），上限照樣把已刪除的項目算進去（每個網站 <see cref="SiteRules.MaxItemsPerSite"/> 個，實際碰不到）；
    /// 網站頁不列已刪除的項目，所以也取消不了它們的連結：為了復原不用重連，不為這個另外做清理。
    /// </summary>
    Task<Result<SiteDetail>> LinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken);

    /// <summary>取消項目的連結。權限同連結；封存的網站也可以。本來就沒連著時什麼都不做。</summary>
    Task<Result<SiteDetail>> UnlinkItemAsync(Actor actor, long number, string itemKey, CancellationToken cancellationToken);

    /// <summary>
    /// 連到這個專案的網站（含封存的，依名稱）。專案看不到或不存在是 404 <c>project.not_found</c>（工作引擎的代碼）；
    /// 訪客看得到專案時是空的清單。
    /// </summary>
    Task<Result<IReadOnlyList<SiteSummary>>> ListForProjectAsync(Actor actor, string projectKey, CancellationToken cancellationToken);

    /// <summary>
    /// 連到這個項目的網站（含封存的，依名稱）。項目看不到、不存在或已刪除是 404 <c>item.not_found</c>（工作引擎的代碼）；
    /// 訪客看得到項目時是空的清單。
    /// </summary>
    Task<Result<IReadOnlyList<SiteSummary>>> ListForItemAsync(Actor actor, string itemKey, CancellationToken cancellationToken);

    /// <summary>
    /// 項目清單依網站篩選用（internal/HANDOFF-sites-2.md）：連到這個網站的全部項目的編號（Guid），含已刪除與呼叫者看不到的——
    /// 看不看得到交給工作引擎的清單照 ItemScope 過濾，這裡不重複判斷。網站看不到（不存在、別的組織、訪客）是 <see cref="KnowledgeErrorCodes.SiteNotFound"/>；
    /// 封存的網站照樣回。預設實作丟 <see cref="NotSupportedException"/>，讓各處的假物件不必跟著改。
    /// </summary>
    Task<Result<IReadOnlyList<Guid>>> LinkedItemIdsAsync(Actor actor, long number, CancellationToken cancellationToken) =>
        throw new NotSupportedException();

    /// <summary>
    /// 項目表格的「網站」欄用：這個專案裡呼叫者看得到（照 ItemScope、沒刪除）、而且連了至少一個網站的項目，各自連的網站（含封存的，依名稱）。
    /// 專案看不到或不存在是 404 <c>project.not_found</c>（工作引擎的代碼）；訪客看得到專案時是空的清單。順序不保證。
    /// 預設實作丟 <see cref="NotSupportedException"/>。
    /// </summary>
    Task<Result<IReadOnlyList<ItemSites>>> ListForProjectItemsAsync(Actor actor, string projectKey, CancellationToken cancellationToken) =>
        throw new NotSupportedException();
}
