import { t } from '@lingui/core/macro';
import type { SiteRef } from '../api/siteTypes';

/** 網站的篩選（項目清單的 `site=<流水號>`）：網址、存的檢視與「我的工作」共用。 */

/** 清單裡網站名稱後面接的標記（名稱另外畫時用）。 */
export function archivedSiteSuffix(): string {
  return t`（已封存）`;
}

type SiteName = Pick<SiteRef, 'number' | 'name' | 'archivedAt'>;

/** 網址可能是手打的：不是正整數的略過，不要讓後端回 query.invalid 把整張表擋掉。 */
export function parseSiteFilter(value: string | null): number | null {
  const text = value?.trim() ?? '';
  return /^[1-9]\d{0,14}$/.test(text) ? Number(text) : null;
}

/**
 * 網站的條件指到看不到的網站（不存在、網址手打、訪客）時拿掉：後端對看不到的網站回 422 query.invalid，整張表就擋掉了。
 * sites 是看得到的網站（含封存的）；null 是清單還沒載入或讀不到，先留著，不誤拿掉。
 */
export function knownSite(site: number | null, sites: readonly Pick<SiteRef, 'number'>[] | null): number | null {
  if (site === null || sites === null) return site;
  return sites.some((candidate) => candidate.number === site) ? site : null;
}

/** 篩選與標籤上的網站名稱：封存的標「已封存」，網站清單還沒載入（或讀不到）時用編號。 */
export function siteLabel(number: number, sites: readonly SiteName[] | null): string {
  const site = sites?.find((candidate) => candidate.number === number);
  if (site === undefined) return t`網站 #${number}`;
  if (site.archivedAt === null) return site.name;
  const name = site.name;
  return t`${name}（已封存）`;
}
