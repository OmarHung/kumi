import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import type { ViewDefinition } from '../../api/blueprint';
import { isSortableField } from '../../domain/fieldFilters';
import { STATE_CATEGORY_LABELS } from '../../domain/labels';
import type { SettingsDraft } from '../../domain/settingsDraft';
import { displayName } from '../../domain/settingsNames';
import { assignableRoles } from '../../domain/settingsRoles';
import { STATE_CATEGORY_ORDER } from '../../domain/settingsViews';
import type { SelectOption } from '../../components/Select/Select';
import type { ChecklistOption } from './Checklist';

/** 檢視那一列的下拉與勾選的選項，都從草稿算：剛新增、還沒送出的類型、欄位、角色也選得到。 */

/** 模組層級的選項表：label 做成 getter，讀的時候才依目前的語系翻譯（檔案載入時還不知道語系）。 */
function lazyOptions(entries: readonly (readonly [string, MessageDescriptor])[]): readonly SelectOption[] {
  return entries.map(([value, descriptor]) => ({
    value,
    get label() {
      return i18n._(descriptor);
    },
  }));
}

export const LAYOUT_OPTIONS: readonly SelectOption[] = lazyOptions([
  ['table', msg`表格`],
  ['board', msg`看板`],
]);

export const NO_SORT = '';

/** 專案頁的表格能排序的核心欄位（domain/itemFilters.ts 的 SORT_FIELDS 裡藍圖也認得的那幾個）。 */
const CORE_SORT_FIELDS: readonly SelectOption[] = lazyOptions([
  ['title', msg`標題`],
  ['state', msg`狀態`],
  ['priority', msg`優先度`],
  ['start_date', msg`開始日`],
  ['due_date', msg`到期日`],
  ['estimate', msg`估計`],
]);

/** 目前的值不在選項裡（藍圖檔寫的、專案頁用不到的）時補一個，下拉才不會是空的；名稱就是那個 key。 */
function withCurrent(options: readonly SelectOption[], current: string | undefined): readonly SelectOption[] {
  return current === undefined || options.some((option) => option.value === current) ? options : [...options, { value: current, label: current }];
}

export function sortFieldOptions(draft: SettingsDraft, view: ViewDefinition): readonly SelectOption[] {
  const custom = draft.fields.filter(isSortableField).map((field) => ({ value: field.key, label: displayName(field) }));
  return withCurrent([{ value: NO_SORT, label: t`不排序` }, ...CORE_SORT_FIELDS, ...custom], view.sort?.[0]?.field);
}

export const DIRECTION_OPTIONS: readonly SelectOption[] = lazyOptions([
  ['asc', msg`遞增`],
  ['desc', msg`遞減`],
]);

export const STATE_GROUP_VALUE = 'state';

/** 看板可以依什麼分欄：狀態、負責人、單選欄位（專案頁的看板有的那幾種）。 */
export function groupOptions(draft: SettingsDraft, view: ViewDefinition): readonly SelectOption[] {
  const fields = draft.fields.filter((field) => field.type === 'single_select').map((field) => ({ value: field.key, label: displayName(field) }));
  return withCurrent([{ value: STATE_GROUP_VALUE, label: t`狀態` }, { value: 'assignee', label: t`負責人` }, ...fields], view.groupBy);
}

/**
 * 表格可以顯示的欄（藍圖的欄位名稱）：核心欄位加自訂欄位。編號與標題一定顯示，不在這裡；
 * 藍圖檔裡寫的 title 不是選項，勾選時照樣留著（Checklist 留下選項以外的值）。
 */
export function columnOptions(draft: SettingsDraft): readonly ChecklistOption[] {
  const core: readonly ChecklistOption[] = [
    ...(draft.itemTypes.length > 1 ? [{ key: 'item_type', label: t`類型` }] : []),
    { key: 'state', label: t`狀態` },
    { key: 'assignee', label: t`負責人` },
    { key: 'priority', label: t`優先度` },
    { key: 'start_date', label: t`開始日` },
    { key: 'due_date', label: t`到期日` },
    { key: 'estimate', label: t`估計` },
    ...(draft.itemTypes.some((type) => type.parents.length > 0) ? [{ key: 'parent', label: t`上層項目` }] : []),
  ];
  return [...core, ...draft.fields.map((field) => ({ key: field.key, label: displayName(field) }))];
}

export const ANY_ASSIGNEE = '';

export const ASSIGNEE_OPTIONS: readonly SelectOption[] = lazyOptions([
  [ANY_ASSIGNEE, msg`所有人`],
  ['me', msg`我（看的人自己）`],
  ['unassigned', msg`沒有負責人`],
]);

export function typeOptions(draft: SettingsDraft): readonly ChecklistOption[] {
  return draft.itemTypes.map((type) => ({ key: type.key, label: displayName(type) }));
}

/** 篩選的狀態：選了類型時是它們的流程的狀態，沒選是所有流程的；同一個 key 只列一次。 */
export function stateOptions(draft: SettingsDraft, view: ViewDefinition): readonly ChecklistOption[] {
  const types = view.filter?.itemTypes ?? [];
  const workflowKeys = draft.itemTypes.filter((type) => types.length === 0 || types.includes(type.key)).map((type) => type.workflow);
  const states = draft.workflows.filter((workflow) => workflowKeys.includes(workflow.key)).flatMap((workflow) => workflow.states);
  return states
    .filter((state, index) => states.findIndex((other) => other.key === state.key) === index)
    .map((state) => ({ key: state.key, label: displayName(state) }));
}

export const CATEGORY_OPTIONS: readonly ChecklistOption[] = STATE_CATEGORY_ORDER.map((category) => ({
  key: category,
  get label() {
    return STATE_CATEGORY_LABELS[category];
  },
}));

export function roleOptions(draft: SettingsDraft): readonly ChecklistOption[] {
  return assignableRoles(draft).map((role) => ({ key: role.key, label: displayName(role) }));
}
