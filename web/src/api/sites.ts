import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { apiRequest } from './http';
import { queryKeys } from './queryKeys';
import type { ItemSites, NewSite, Site, SiteListEntry, SiteListQuery, SitePatch, SiteRef } from './siteTypes';

/**
 * 網站清單的端點（internal/HANDOFF-sites.md 第 3 節）。全部只能用 Cookie。
 * 看不到的網站和不存在一樣是 404 site.not_found；不能做（訪客建立、沒有 project.manage 卻要連專案、沒有 item.update 卻要連項目）是 403 knowledge.forbidden；
 * 網站封存了是 409 site.archived。
 */

/** 和伺服器的 SiteRules 一樣。 */
export const SITE_NAME_MAX = 100;
export const SITE_URL_MAX = 2_048;
export const SITE_DESCRIPTION_MAX = 50_000;
export const SITE_SEARCH_MAX = 100;

/** 409：送出的 expectedDescriptionRevision 不是現在的（別人先改了說明），什麼都沒改。 */
export const SITE_DESCRIPTION_CONFLICT = 'site.description_conflict';
export const SITE_ARCHIVED = 'site.archived';
export const SITE_NAME_TAKEN = 'site.name_taken';
export const SITE_LINK_LIMIT_REACHED = 'site.link_limit_reached';

export function sitePath(number: number): string {
  return `/v1/sites/${String(number)}`;
}

/** 網站頁在網頁上的網址。 */
export function sitePagePath(number: number): string {
  return `/sites/${String(number)}`;
}

function listSearch(query: SiteListQuery): string {
  const params = new URLSearchParams();
  const text = query.q?.trim() ?? '';
  if (text !== '') params.set('q', text);
  if (query.archived === true) params.set('archived', '1');
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  const search = params.toString();
  return search === '' ? '' : `?${search}`;
}

/** 看得到的網站：沒封存的在前（archived 時封存的接在後面），再依名稱。訪客是空的。 */
export function listSites(query: SiteListQuery = {}, signal?: AbortSignal): Promise<readonly SiteListEntry[]> {
  return apiRequest<readonly SiteListEntry[]>(`/v1/sites${listSearch(query)}`, { signal });
}

export function getSite(number: number, signal?: AbortSignal): Promise<Site> {
  return apiRequest<Site>(sitePath(number), { signal });
}

export function createSite(site: NewSite): Promise<Site> {
  return apiRequest<Site>('/v1/sites', { method: 'POST', body: site });
}

export function updateSite(number: number, patch: SitePatch): Promise<Site> {
  return apiRequest<Site>(sitePath(number), { method: 'PATCH', body: patch });
}

export function setSiteArchived(number: number, archived: boolean): Promise<Site> {
  return apiRequest<Site>(`${sitePath(number)}/${archived ? 'archive' : 'unarchive'}`, { method: 'POST' });
}

export function linkSiteProject(number: number, projectKey: string): Promise<Site> {
  return apiRequest<Site>(`${sitePath(number)}/projects`, { method: 'POST', body: { projectKey } });
}

export function unlinkSiteProject(number: number, projectKey: string): Promise<Site> {
  return apiRequest<Site>(`${sitePath(number)}/projects/${encodeURIComponent(projectKey)}`, { method: 'DELETE' });
}

export function linkSiteItem(number: number, itemKey: string): Promise<Site> {
  return apiRequest<Site>(`${sitePath(number)}/items`, { method: 'POST', body: { itemKey } });
}

export function unlinkSiteItem(number: number, itemKey: string): Promise<Site> {
  return apiRequest<Site>(`${sitePath(number)}/items/${encodeURIComponent(itemKey)}`, { method: 'DELETE' });
}

/** 連到這個專案的網站（含封存的，依名稱）。訪客是空的。 */
export function listProjectSites(projectKey: string, signal?: AbortSignal): Promise<readonly SiteRef[]> {
  return apiRequest<readonly SiteRef[]>(`/v1/projects/${encodeURIComponent(projectKey)}/sites`, { signal });
}

/** 連到這個項目的網站（含封存的，依名稱）。訪客是空的。 */
export function listItemSites(itemKey: string, signal?: AbortSignal): Promise<readonly SiteRef[]> {
  return apiRequest<readonly SiteRef[]>(`/v1/items/${encodeURIComponent(itemKey)}/sites`, { signal });
}

/** 專案裡每個連了網站的項目各連到哪些網站（含封存的）：項目表格的「網站」欄用。沒有連網站的項目不在清單裡；訪客是空的。 */
export function getProjectItemSites(projectKey: string, signal?: AbortSignal): Promise<readonly ItemSites[]> {
  return apiRequest<readonly ItemSites[]>(`/v1/projects/${encodeURIComponent(projectKey)}/item-sites`, { signal });
}

interface SiteListOptions {
  readonly enabled?: boolean;
  /**
   * 換條件時先留著上一份清單，新的讀到才換（清單頁的搜尋框：每換一次字就閃一下骨架很吵）。
   * 快速跳轉不用：它要的是「換字之後舊的結果不算數」。
   */
  readonly keepsPreviousData?: boolean;
}

export function useSites(query: SiteListQuery = {}, options: SiteListOptions = {}) {
  return useQuery({
    queryKey: queryKeys.siteList(query),
    queryFn: ({ signal }) => listSites(query, signal),
    enabled: options.enabled ?? true,
    placeholderData: options.keepsPreviousData === true ? keepPreviousData : undefined,
  });
}

export function useSite(number: number) {
  return useQuery({
    queryKey: queryKeys.site(number),
    queryFn: ({ signal }) => getSite(number, signal),
  });
}

export function useProjectSites(projectKey: string, options: { readonly enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.projectSites(projectKey),
    queryFn: ({ signal }) => listProjectSites(projectKey, signal),
    enabled: options.enabled ?? true,
  });
}

/** 表格的「網站」欄：只在這一欄顯示時才呼叫（元件有掛上才查）。 */
export function useProjectItemSites(projectKey: string, options: { readonly enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.projectItemSites(projectKey),
    queryFn: ({ signal }) => getProjectItemSites(projectKey, signal),
    enabled: options.enabled ?? true,
  });
}

export function useItemSites(itemKey: string, options: { readonly enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.itemSites(itemKey),
    queryFn: ({ signal }) => listItemSites(itemKey, signal),
    enabled: options.enabled ?? true,
  });
}

/**
 * 任何網站的寫入成功之後：這個網站的快取直接換成回應，其他和網站有關的（清單、專案與項目的「網站」區）全部重抓。
 * 連結改的是兩邊，只失效一邊的話另一頁會停在舊的。
 */
export function afterSiteWrite(queryClient: QueryClient, saved: Site): void {
  queryClient.setQueryData(queryKeys.site(saved.number), saved);
  invalidateSiteQueries(queryClient);
}

/**
 * 網站的資料變了（自己寫的、或套用了 AI 的網站建議）：清單、每個網站、專案與項目的「網站」區、表格的「網站」欄、依網站篩的項目清單一起失效。
 * 不知道改了哪幾個網站時（動作建議一次可能改好幾個）用它。
 */
export function invalidateSiteQueries(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.sites, exact: false, refetchType: 'active' });
  void queryClient.invalidateQueries({ predicate: (query) => isSitesOfProjectOrItem(query.queryKey) });
  // 依網站篩的項目清單：連結或取消連結之後，哪些項目符合變了，前端判斷不了，整份重抓。
  void queryClient.invalidateQueries({ predicate: (query) => isSiteFilteredItemList(query.queryKey) });
}

// 專案的清單 ['project', 專案, 'items', 條件, …]、「我的工作」的清單 ['my-work', 'items', 條件, …]。
function isSiteFilteredItemList(key: readonly unknown[]): boolean {
  const query = key[0] === 'project' && key[2] === 'items' ? key[3] : key[0] === 'my-work' && key[1] === 'items' ? key[2] : undefined;
  return typeof query === 'object' && query !== null && Reflect.get(query, 'site') !== undefined;
}

function isSitesOfProjectOrItem(key: readonly unknown[]): boolean {
  return (key[0] === 'project' || key[0] === 'item') && key[2] === 'sites';
}

/** 建立、修改、封存、連結與取消連結共用：成功後照 afterSiteWrite 更新快取。 */
export function useSiteWrite<TVariables>(write: (variables: TVariables) => Promise<Site>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSuccess: (saved) => {
      afterSiteWrite(queryClient, saved);
    },
  });
}
