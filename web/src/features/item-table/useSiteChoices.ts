import { useSites } from '../../api/sites';
import type { SiteListEntry } from '../../api/siteTypes';
import { useCurrentUser } from '../../auth/CurrentUser';

export interface SiteChoices {
  readonly sites: readonly SiteListEntry[] | null;
  /** 清單還在讀（讀不到不算）：網址帶著網站條件時，項目清單等它回來才送（看不到的網站要先拿掉，不然後端回 422）。 */
  readonly isPending: boolean;
}

/**
 * 看得到的網站（含封存的，沒封存的在前）：依網站篩選的選項、標籤與「網址指到看不到的網站」的判斷都用它。
 * 訪客看不到任何網站，是空的（網址上的 site 條件會被拿掉）；null 是還沒載入或讀不到，先不下判斷。
 */
export function useSiteChoices(isEnabled = true): SiteChoices {
  const isGuest = useCurrentUser().role === 'guest';
  const isQueried = isEnabled && !isGuest;
  const query = useSites({ archived: true }, { enabled: isQueried });
  if (isGuest) return { sites: [], isPending: false };
  return { sites: query.data ?? null, isPending: isQueried && query.isPending };
}
