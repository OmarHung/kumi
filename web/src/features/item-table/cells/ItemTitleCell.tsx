import { t } from '@lingui/core/macro';
import type { Item } from '../../../api/types';
import { Icon } from '../../../components/Icon/Icon';
import { useRowNesting } from '../NestingContext';
import { TitleLinkCell } from './CoreCells';
import styles from './ItemTitleCell.module.css';

interface NestToggleProps {
  readonly itemKey: string;
  readonly count: number;
  readonly isExpanded: boolean;
  readonly onToggle: (itemKey: string) => void;
}

/**
 * 展開、收起下層項目的按鈕：箭頭加下層的數量，名稱固定是「N 個下層項目」，展開了沒有看 aria-expanded（APG 的 disclosure）。
 * 放在標題的連結後面、靠格子的右緣：上下移動停在每一列的第一個元素，有沒有下層都先到標題（按 Enter 照樣是打開項目），
 * 往右一格才到這顆按鈕。data-grid-action：它不是編輯用的按鈕，F2 不按它；data-grid-disclosure：展開了方向鍵照樣在
 * 格子之間走，不當成開著的下拉（lib/rovingGrid.ts）。
 */
function NestToggle({ itemKey, count, isExpanded, onToggle }: NestToggleProps) {
  return (
    <button
      type="button"
      className={styles.nestToggle}
      aria-label={t`${count} 個下層項目`}
      aria-expanded={isExpanded}
      title={isExpanded ? t`收起下層項目` : t`展開 ${count} 個下層項目`}
      data-grid-action=""
      data-grid-disclosure=""
      onClick={() => {
        onToggle(itemKey);
      }}
    >
      <Icon name={isExpanded ? 'chevronDown' : 'chevronRight'} />
      <span className={styles.nestCount}>{count}</span>
    </button>
  );
}

/**
 * 表格的標題格。下層項目收在上層底下時（NestingContext）多兩件事：依層級縮排、下層的前面一個箭頭，
 * 有下層的列在標題後面多一顆展開的按鈕。沒有收的時候就是原本的標題連結。
 */
export function ItemTitleCell({ item }: { readonly item: Item }) {
  const nesting = useRowNesting(item.key);
  if (nesting === null) return <TitleLinkCell item={item} />;
  const { row, toggle } = nesting;
  return (
    <div className={styles.nestedTitle}>
      <TitleLinkCell item={item} depth={row.depth} />
      {row.childCount > 0 && <NestToggle itemKey={item.key} count={row.childCount} isExpanded={row.isExpanded} onToggle={toggle} />}
    </div>
  );
}
