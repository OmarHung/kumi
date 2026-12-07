import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { knownSite } from '../../domain/siteFilter';
import { useSiteChoices } from '../item-table/useSiteChoices';
import { myWorkFiltersFromParams, myWorkLayoutOf, type MyWorkFilters, type MyWorkLayout } from '../../domain/myWorkView';
import { withMyWorkFilters } from './myWorkUrl';

export interface MyWorkUrlState {
  readonly layout: MyWorkLayout;
  /** 網址上的條件，原樣（還沒照選的專案清掉不屬於它的類型、狀態）。 */
  readonly urlFilters: MyWorkFilters;
  /** 換上新的條件。不留歷史紀錄：上一頁應該回到上一個畫面，不是上一個篩選；版面、分組、開著的面板留著。 */
  readonly setFilters: (next: MyWorkFilters) => void;
}

/** 「我的工作」的版面與條件都放在網址（domain/myWorkView.ts）：重新整理、分享、上一頁都對。 */
export function useMyWorkUrlState(): MyWorkUrlState {
  const [searchParams, setSearchParams] = useSearchParams();
  const layout = myWorkLayoutOf(searchParams);
  const { sites } = useSiteChoices();
  // 網址指到看不到的網站（手打、訪客）時拿掉，不讓後端回 422 把整頁擋掉；清單還沒載入時先留著。
  const urlFilters = useMemo(() => {
    const filters = myWorkFiltersFromParams(searchParams);
    return { ...filters, site: knownSite(filters.site, sites) };
  }, [searchParams, sites]);
  const setFilters = useCallback(
    (next: MyWorkFilters) => {
      setSearchParams((previous) => withMyWorkFilters(previous, next), { replace: true });
    },
    [setSearchParams],
  );
  return { layout, urlFilters, setFilters };
}
