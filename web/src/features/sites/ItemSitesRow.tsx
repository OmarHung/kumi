import { useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { errorMessage, isApiError } from '../../api/http';
import { linkSiteItem, unlinkSiteItem, useItemSites, useSiteWrite, useSites } from '../../api/sites';
import type { SiteRef } from '../../api/siteTypes';
import type { ItemDetail } from '../../api/types';
import { useCurrentUser } from '../../auth/CurrentUser';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { useProjectTable } from '../item-table/ProjectTableContext';
import { SiteLinkPicker } from './SiteLinkPicker';
import { SiteTag } from './SiteTag';
import { useUnlinkFocus } from './useUnlinkFocus';
import styles from './ItemSitesRow.module.css';

const FORBIDDEN = 'knowledge.forbidden';

export interface ItemSitesRowData {
  /** 這個項目連著的網站（含封存的，依名稱）。 */
  readonly linked: readonly SiteRef[];
  /** 可以再連的：沒封存、還沒連。 */
  readonly candidates: readonly SiteRef[];
  readonly canEdit: boolean;
}

export interface ItemSitesRowState {
  /** 兩個查詢（組織的網站、這個項目的網站）還在載入：欄位區等它們一起載入完才畫，列不會事後長出來。 */
  readonly isPending: boolean;
  /** null：不畫這一列（訪客、讀取失敗、沒有東西可看也沒有東西可連）。 */
  readonly row: ItemSitesRowData | null;
}

/**
 * 項目的「網站」列要不要畫、畫什麼。訪客不查。讀取失敗就不畫這一列，不擋其他欄位。
 * 能不能改：有 item.update 而且專案沒封存（後端封存時也沒有這個權限，畫面先收起來）。
 * 沒有可看的也沒有可連的（唯讀、沒連任何網站）就整列不畫，免得留一個空的列。
 * 例外：同一次瀏覽這個項目時畫過了，就一直畫（取消連結最後一個網站、條件變成不成立時，列不當場消失，
 * 焦點才有地方去）；換到別的項目再照條件。
 */
export function useItemSitesRow(item: ItemDetail): ItemSitesRowState {
  const isGuest = useCurrentUser().role === 'guest';
  const { detail } = useProjectTable();
  const [shownFor, setShownFor] = useState<string | null>(null);
  const all = useSites({}, { enabled: !isGuest });
  const linkedQuery = useItemSites(item.key, { enabled: !isGuest });
  if (isGuest) return { isPending: false, row: null };
  if (all.isPending || linkedQuery.isPending) return { isPending: true, row: null };
  if (all.data === undefined || linkedQuery.data === undefined) return { isPending: false, row: null };

  const canEdit = detail.myPermissions.includes('item.update') && detail.project.archivedAt === null;
  const linkedNumbers = new Set(linkedQuery.data.map((site) => site.number));
  const candidates = all.data.filter((site) => site.archivedAt === null && !linkedNumbers.has(site.number));
  const isVisible = linkedQuery.data.length > 0 || (canEdit && candidates.length > 0);
  if (isVisible && shownFor !== item.key) setShownFor(item.key);
  return { isPending: false, row: isVisible || shownFor === item.key ? { linked: linkedQuery.data, candidates, canEdit } : null };
}

function writeError(error: unknown): string {
  return isApiError(error) && error.code === FORBIDDEN ? t`要有這個項目的編輯權限才能連結網站。` : errorMessage(error);
}

/** 「網站」列的值：標籤、（能改時）「連結網站」。寫入的失敗寫在標籤下面。 */
export function ItemSitesValue({ item, row }: { readonly item: ItemDetail; readonly row: ItemSitesRowData }) {
  const link = useSiteWrite((site: SiteRef) => linkSiteItem(site.number, item.key));
  const unlink = useSiteWrite((site: SiteRef) => unlinkSiteItem(site.number, item.key));
  const valueRef = useRef<HTMLDivElement>(null);
  const focus = useUnlinkFocus(valueRef, row.linked.map((site) => String(site.number)));
  const pickerRef = useRef<HTMLButtonElement>(null);
  const isBusy = link.isPending || unlink.isPending;
  const error = link.error ?? unlink.error;
  return (
    <div ref={valueRef} className={styles.value} tabIndex={-1}>
      <div className={styles.tags}>
        {row.linked.map((site) => (
          <SiteTag
            key={site.number}
            site={site}
            isBusy={isBusy}
            onUnlink={
              row.canEdit
                ? () => {
                    if (isBusy) return;
                    link.reset();
                    focus.begin(String(site.number), [pickerRef, valueRef]);
                    unlink.mutate(site, { onSuccess: focus.onSuccess });
                  }
                : undefined
            }
          />
        ))}
        {row.canEdit && (
          <SiteLinkPicker
            ref={pickerRef}
            candidates={row.candidates}
            isBusy={isBusy}
            emptiedFocusRef={valueRef}
            onPick={(site) => {
              if (isBusy) return;
              unlink.reset();
              link.mutate(site);
            }}
          />
        )}
      </div>
      <FormAlert message={error === null ? null : writeError(error)} />
    </div>
  );
}
