import { useLayoutEffect, useMemo, useRef } from 'react';
import type { Item } from '../../api/types';
import { ancestorKeys, nestItems, type NestedRow } from '../../domain/itemNesting';
import { useItemPanel } from '../item-page/ItemPanelContext';
import type { ItemNesting } from './useItemNesting';

/** 收在上層底下時表格要畫的東西：看得到的列（照畫面的順序）與每一列的層級。 */
export interface NestedView {
  readonly items: readonly Item[];
  readonly rows: ReadonlyMap<string, NestedRow>;
  readonly toggle: (itemKey: string) => void;
}

/**
 * 旁邊的面板開著的項目在收起來的上層底下時，展開它的上層：表格上要看得到開著的那一列（aria-current），
 * 面板的上一個、下一個也從它開始走。只在開著的項目或它的上層換了的時候展開一次（例如載入更多才載到上層）：
 * 之後使用者自己收起來就照他的，重抓不會又打開。在畫出來之前展開（useLayoutEffect），不會先閃一下。
 */
function useRevealOpenItem(nesting: ItemNesting | null, items: readonly Item[]): void {
  const openKey = useItemPanel()?.openKey ?? null;
  const isActive = nesting?.isNested === true;
  const reveal = nesting?.reveal;
  // 編號裡沒有逗號（專案代號加流水號），接成字串比對：items 每次重抓都是新的陣列，內容沒變就不必再展開。
  const ancestors = isActive && openKey !== null ? ancestorKeys(items, openKey).join(',') : '';
  const signature = isActive && openKey !== null ? `${openKey}>${ancestors}` : null;
  const revealed = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (signature === revealed.current) return;
    revealed.current = signature;
    if (reveal !== undefined && ancestors !== '') reveal(ancestors.split(','));
  }, [signature, ancestors, reveal]);
}

/** 沒有勾「下層項目收在上層項目底下」（或專案沒有上下層）時是 null：表格照原本一個項目一列。 */
export function useNestedRows(nesting: ItemNesting | null, items: readonly Item[]): NestedView | null {
  useRevealOpenItem(nesting, items);
  const isActive = nesting?.isNested === true;
  const expanded = nesting?.expanded;
  const toggle = nesting?.toggle;
  return useMemo(() => {
    if (!isActive || expanded === undefined || toggle === undefined) return null;
    const rows = nestItems(items, expanded);
    return { items: rows.map((row) => row.item), rows: new Map(rows.map((row) => [row.item.key, row])), toggle };
  }, [isActive, items, expanded, toggle]);
}
