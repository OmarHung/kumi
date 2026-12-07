import { useSites } from '../../api/sites';
import type { SiteListEntry } from '../../api/siteTypes';
import { useCurrentUser } from '../../auth/CurrentUser';
import type { ItemSearchStatus } from './useItemSearch';
import { useSettledText } from './useSettledText';

/** 網站組最多列這麼多個：快速跳轉是找一個，要瀏覽整份清單去網站頁。 */
export const SITE_SEARCH_LIMIT = 5;

export interface SiteSearch {
  readonly status: ItemSearchStatus;
  /** 只有 done 時有東西；換字之後舊的結果不留著。 */
  readonly sites: readonly SiteListEntry[];
  readonly isSettled: boolean;
}

/**
 * 用網站清單的搜尋（GET /v1/sites?q=）找名稱、網址或說明裡的字。和項目、專案說明的搜尋同一個時間點才送（停下來 300ms）；
 * 訪客不查（清單永遠是空的）。查不到或失敗時只是這一組沒有東西，其他組照樣有結果。
 */
export function useSiteSearch(query: string): SiteSearch {
  const isGuest = useCurrentUser().role === 'guest';
  const text = query.trim();
  const settled = useSettledText(text);
  const result = useSites({ q: settled, limit: SITE_SEARCH_LIMIT }, { enabled: !isGuest && settled !== '' });

  const isSettled = settled === text;
  if (isGuest || text === '') return { status: 'off', sites: [], isSettled };
  if (!isSettled || result.isPending) return { status: 'pending', sites: [], isSettled };
  if (result.isError) return { status: 'error', sites: [], isSettled };
  return { status: 'done', sites: result.data, isSettled };
}
