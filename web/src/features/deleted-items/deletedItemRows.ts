import type { ProjectBlueprint } from '../../api/blueprint';
import type { DeletedItemSummary } from '../../api/itemRecovery';
import { findItemType } from '../../domain/blueprint';
import { t } from '@lingui/core/macro';

export function unknownDeleter(): string {
  return t`未記錄`;
}

/** 類型的名稱；藍圖已經沒有這個類型時是 key 加「（已移除的類型）」（復原會被擋下，這裡先說清楚）。 */
export function deletedItemTypeLabel(blueprint: ProjectBlueprint, item: DeletedItemSummary): string {
  const itemType = findItemType(blueprint, item.type);
  const typeKey = item.type;
  return itemType === undefined ? t`${typeKey}（已移除的類型）` : itemType.name;
}

/** 復原按鈕的名稱：帶編號，同一頁好幾顆才分得出來。 */
export function restoreLabel(item: DeletedItemSummary): string {
  const itemKey = item.key;
  return t({ message: `復原 ${itemKey}`, context: '按鈕' });
}
