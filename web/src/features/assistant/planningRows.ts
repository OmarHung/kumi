import { t } from '@lingui/core/macro';
import type { PlanningChange, PlanningValues } from '../../api/aiTypes';
import { formatDate } from '../../domain/dates';

/** 一筆的第一行：「新增週期」「修改里程碑」。動詞與名詞的順序各語言不同，所以六種組合各自成句。 */
export function planningHeading(change: PlanningChange): string {
  const isCycle = change.target === 'cycle';
  switch (change.action) {
    case 'create':
      return isCycle ? t`新增週期` : t`新增里程碑`;
    case 'update':
      return isCycle ? t`修改週期` : t`修改里程碑`;
    case 'delete':
      return isCycle ? t`刪除週期` : t`刪除里程碑`;
  }
}

/** 週期是「名稱（開始 – 結束）」，里程碑是「名稱（到期 日期）」；沒有日期的只寫名稱。 */
function valuesText(target: PlanningChange['target'], values: PlanningValues): string {
  if (target === 'cycle') {
    if (values.startDate === null || values.endDate === null) return values.name;
    const name = values.name;
    const startDate = formatDate(values.startDate);
    const endDate = formatDate(values.endDate);
    return t`${name}（${startDate} – ${endDate}）`;
  }
  if (values.dueDate === null) return values.name;
  const name = values.name;
  const dueDate = formatDate(values.dueDate);
  return t`${name}（到期 ${dueDate}）`;
}

export interface PlanningLine {
  /** 修改時的「之前」；新增、刪除沒有。 */
  readonly before: string | null;
  readonly after: string;
  /** 刪除時補的一行：裡面的項目會變成沒有週期、里程碑。 */
  readonly note: string | null;
}

/** 一筆變更要給人看的內容；資料不合規格（該有的前後值是 null）時寫「（讀不到內容）」。 */
export function planningLine(change: PlanningChange): PlanningLine {
  const unknown = t`（讀不到內容）`;
  const { target, action, before, after } = change;
  if (action === 'create') return { before: null, after: after === null ? unknown : valuesText(target, after), note: null };
  if (action === 'update') {
    const descriptionChanged = target === 'milestone' && before !== null && after !== null && before.description !== after.description;
    const afterText = after === null ? unknown : valuesText(target, after);
    return {
      before: before === null ? null : valuesText(target, before),
      after: descriptionChanged ? t`${afterText}，說明也會改` : afterText,
      note: null,
    };
  }
  const count = change.itemCount ?? 0;
  const note = count === 0 ? null : target === 'cycle' ? t`裡面的 ${count} 個項目會變成沒有週期` : t`裡面的 ${count} 個項目會變成沒有里程碑`;
  return { before: null, after: before === null ? unknown : valuesText(target, before), note };
}
