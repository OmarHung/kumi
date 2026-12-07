import type { StateCategory } from './blueprint';
import type { Instant, PersonRef } from './types';

/**
 * 網站清單的型別（internal/HANDOFF-sites.md 第 3 節的 HTTP 合約）。
 * 網站屬於組織：組織的擁有者、管理員、一般成員看得到、都能寫，訪客看不到（清單是空的、單一網站是 404）。
 * 封存的網站（下線了）只能看、取消連結與取消封存。
 */

/** 清單上、專案與項目的「網站」區看到的一個網站。 */
export interface SiteRef {
  /** 組織裡的流水號，網址用它（/sites/12）。 */
  readonly number: number;
  readonly name: string;
  /** 主要的網址（http 或 https）；沒有是 null。 */
  readonly url: string | null;
  readonly archivedAt: Instant | null;
}

/** 連結的專案（只列自己看得到的）。 */
export interface SiteProjectRef {
  readonly key: string;
  readonly name: string;
  readonly isArchived: boolean;
}

/** GET /v1/sites 的一列。 */
export interface SiteListEntry extends SiteRef {
  readonly updatedAt: Instant;
  readonly updatedBy: PersonRef;
  readonly projects: readonly SiteProjectRef[];
  /** 搜尋只在說明比對到時，說明裡比對到的那一行（最多 80 字）；其他情形是 null。 */
  readonly snippet: string | null;
}

/** 項目表格的「網站」欄：GET /v1/projects/{key}/item-sites 的一筆。 */
export interface ItemSites {
  readonly itemKey: string;
  readonly sites: readonly SiteRef[];
}

/** 網站頁上的一個專案。canUnlink：自己在那個專案有 project.manage。 */
export interface SiteProjectLink extends SiteProjectRef {
  readonly canUnlink: boolean;
}

/** 網站頁上的一個項目（讀的當下的標題與狀態）。canUnlink：自己在那個專案有 item.update（專案封存時沒有）。 */
export interface SiteItemLink {
  readonly key: string;
  readonly projectKey: string;
  readonly title: string;
  readonly state: string;
  /** 狀態在藍圖裡的名稱；藍圖已經沒有這個狀態時是 key。 */
  readonly stateName: string;
  readonly stateCategory: StateCategory;
  readonly assignee: PersonRef | null;
  readonly updatedAt: Instant;
  readonly canUnlink: boolean;
}

/** GET /v1/sites/{number} 與所有寫入的回應。 */
export interface Site extends SiteRef {
  readonly createdAt: Instant;
  readonly createdBy: PersonRef;
  /** 名稱、網址、說明或封存最後一次改的時刻（連結不算）。 */
  readonly updatedAt: Instant;
  readonly updatedBy: PersonRef;
  /** Markdown；沒寫過或清掉了是 null。 */
  readonly description: string | null;
  /** 說明的版本：0 是沒寫過，說明每真的改一次加 1。改說明時帶著它（expectedDescriptionRevision）。 */
  readonly descriptionRevision: number;
  readonly descriptionUpdatedAt: Instant | null;
  readonly descriptionUpdatedBy: PersonRef | null;
  readonly projects: readonly SiteProjectLink[];
  /** 最近更新的 50 個（看得到的、沒刪除的）。 */
  readonly items: readonly SiteItemLink[];
  /** 看得到的連結項目一共幾個（可能比 items 多）。 */
  readonly itemCount: number;
}

/** POST /v1/sites。 */
export interface NewSite {
  readonly name: string;
  readonly url?: string | null;
  readonly description?: string | null;
}

/** PATCH /v1/sites/{number}：只改有給的；url、description 給 null 是清掉。 */
export interface SitePatch {
  readonly name?: string;
  readonly url?: string | null;
  readonly description?: string | null;
  /** 改說明時帶著開始編輯時的 descriptionRevision；別人在這中間改過就 409 site.description_conflict、什麼都不改。 */
  readonly expectedDescriptionRevision?: number;
}

/** GET /v1/sites 的條件。 */
export interface SiteListQuery {
  /** 名稱、網址或說明包含這段文字（不分大小寫）。 */
  readonly q?: string;
  /** 也列封存的（排在後面）。 */
  readonly archived?: boolean;
  readonly limit?: number;
}
