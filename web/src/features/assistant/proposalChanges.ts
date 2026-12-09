import { msg, t } from '@lingui/core/macro';
import type { ItemFieldChange } from '../../api/aiTypes';
import type { FieldValue, ItemDetail, Member, Priority, ProjectDetail } from '../../api/types';
import type { Cycle, Milestone } from '../../api/planning';
import { findState, itemTypeName } from '../../domain/blueprint';
import { formatDate } from '../../domain/dates';
import { fieldDefinition, formatFieldValue, formatNumber, notAMember } from '../../domain/fields';
import { PRIORITY_LABELS } from '../../domain/labels';
import { lazyLabels } from '../../i18n/lazyLabels';
import { joinNames } from '../../domain/listText';

/** 現在的值：負責人用項目自己帶的名字（對方已經不是成員也查得到），其他欄位照 coreText。 */
function currentCoreText(field: string, item: ItemDetail, context: Context): string {
  if (field === 'assignee') return item.assignee?.displayName ?? emptyValue();
  return coreText(field, currentCore(field, item), context);
}

/** 卡片上的一列：欄位名稱、現在的值（讀不到項目時是 null）與建議的值。 */
export type ChangeRow =
  | {
      readonly kind: 'value';
      readonly field: string;
      readonly label: string;
      readonly before: string | null;
      readonly after: string;
      /** 這一列底下補一行小字（改類型：狀態可能會變）。 */
      readonly note?: string;
    }
  | {
      readonly kind: 'description';
      readonly field: string;
      readonly label: string;
      /** 建議的說明全文；型別對不上時是 null。 */
      readonly text: string | null;
      /** 項目現在的說明（沒有說明是空字串）；還沒讀到項目時是 undefined，卡片只顯示建議的。 */
      readonly before: string | undefined;
      /** 專案的成員；還沒載入時是 undefined（摘要不把人說成「不是成員的人」）。 */
      readonly members: readonly Member[] | undefined;
    };

export function emptyValue(): string {
  return t`（空）`;
}
export function clearedValue(): string {
  return t`（清掉）`;
}

const CORE_LABELS = lazyLabels<string>({
  title: msg`標題`,
  description: msg`說明`,
  status: msg({ message: '狀態', comment: '項目的狀態欄位' }),
  assignee: msg`負責人`,
  type: msg({ message: '類型', comment: '項目的類型欄位' }),
  parentKey: msg({ message: '上層', comment: '上層項目' }),
  cycleId: msg`週期`,
  milestoneId: msg`里程碑`,
  priority: msg`優先度`,
  startDate: msg`開始日`,
  dueDate: msg`到期日`,
  estimate: msg`估計`,
  following: msg`關注狀態`,
});

/** 欄位的名稱；不認得的欄位照原名。 */
function coreLabel(field: string): string {
  return Object.hasOwn(CORE_LABELS, field) ? (CORE_LABELS[field] ?? field) : field;
}

const CUSTOM_PREFIX = 'fields.';

/** 週期與里程碑的名稱；還沒讀到或讀不到時清單是 undefined（不把編號當值顯示），讀不到時另外標 failed。 */
export interface PlanningNames {
  readonly cycles?: readonly Cycle[];
  readonly milestones?: readonly Milestone[];
  readonly cyclesFailed?: boolean;
  readonly milestonesFailed?: boolean;
}

interface Context {
  readonly detail: ProjectDetail | undefined;
  readonly item: ItemDetail | undefined;
  readonly planning: PlanningNames;
}

/** 不認得的值（型別對不上）照原文顯示：物件寫成 JSON，不寫成 [object Object]。 */
function plain(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function isPriority(value: unknown): value is Priority {
  return typeof value === 'string' && value in PRIORITY_LABELS;
}

function personName(personId: unknown, members: readonly Member[]): string {
  return members.find((member) => member.personId === personId)?.displayName ?? notAMember();
}

function priorityText(value: unknown): string {
  return isPriority(value) ? PRIORITY_LABELS[value] : plain(value);
}

function dateText(value: unknown): string {
  return typeof value === 'string' ? formatDate(value) : plain(value);
}

function stateText(context: Context, key: unknown): string {
  const stateKey = plain(key);
  const { detail, item } = context;
  if (detail === undefined || item === undefined) return stateKey;
  return findState(detail.blueprint, item.type, stateKey)?.name ?? stateKey;
}

/** 名單還沒讀到寫「（讀取中）」、讀不到寫「（讀不到名稱）」；讀到了卻沒有這一筆是已經刪除的週期或里程碑。 */
function planningName(
  list: readonly { readonly id: string; readonly name: string }[] | undefined,
  failed: boolean | undefined,
  id: unknown,
  kind: 'cycle' | 'milestone',
): string {
  if (list === undefined) return failed === true ? t`（讀不到名稱）` : t`（讀取中）`;
  return list.find((entry) => entry.id === id)?.name ?? (kind === 'cycle' ? t`（已刪除的週期）` : t`（已刪除的里程碑）`);
}

/** 核心欄位的值（建議的，或項目現在的）轉成人看得懂的字。 */
function coreText(field: string, value: unknown, context: Context): string {
  if (value === null || value === undefined) return emptyValue();
  switch (field) {
    case 'status':
      return stateText(context, value);
    case 'assignee':
      return personName(value, context.detail?.members ?? []);
    case 'type':
      return context.detail === undefined ? plain(value) : itemTypeName(context.detail.blueprint, plain(value));
    case 'parentKey':
      return plain(value);
    case 'cycleId':
      return planningName(context.planning.cycles, context.planning.cyclesFailed, value, 'cycle');
    case 'milestoneId':
      return planningName(context.planning.milestones, context.planning.milestonesFailed, value, 'milestone');
    case 'priority':
      return priorityText(value);
    case 'startDate':
    case 'dueDate':
      return dateText(value);
    case 'estimate':
      return typeof value === 'number' ? formatNumber(value) : plain(value);
    case 'following':
      return value === true ? t`開始關注` : value === false ? t`取消關注` : plain(value);
    default:
      return plain(value);
  }
}

function currentCore(field: string, item: ItemDetail): unknown {
  switch (field) {
    case 'title':
      return item.title;
    case 'status':
      return item.state;
    case 'assignee':
      return item.assignee?.personId ?? null;
    case 'type':
      return item.type;
    case 'parentKey':
      return item.parentKey;
    case 'cycleId':
      return item.cycleId;
    case 'milestoneId':
      return item.milestoneId;
    case 'priority':
      return item.priority;
    case 'startDate':
      return item.startDate;
    case 'dueDate':
      return item.dueDate;
    case 'estimate':
      return item.estimate;
    default:
      return null;
  }
}

function customText(key: string, value: unknown, context: Context): string {
  if (value === null || value === undefined) return emptyValue();
  const definition = context.detail === undefined ? undefined : fieldDefinition(context.detail.blueprint, key);
  // 值的型別對不上藍圖時（套用時工作引擎才會擋）照原文顯示。
  if (definition === undefined) return plain(value);
  return formatFieldValue(definition, value as FieldValue, context.detail?.members ?? []);
}

function rowFor(change: ItemFieldChange, context: Context): ChangeRow {
  const { field, value } = change;
  const { item } = context;
  if (field === 'description' && (typeof value !== 'string' || value.trim() === '')) {
    // 清空說明：不能寫成「改成新的內容」，人看不出按下去會清掉。
    return { kind: 'value', field, label: coreLabel('description'), before: null, after: clearedValue() };
  }
  if (field === 'description') {
    const before = item === undefined ? undefined : (item.description ?? '');
    return {
      kind: 'description',
      field,
      label: coreLabel('description'),
      text: typeof value === 'string' ? value : null,
      before,
      members: context.detail?.members,
    };
  }
  if (field.startsWith(CUSTOM_PREFIX)) {
    const key = field.slice(CUSTOM_PREFIX.length);
    const definition = context.detail === undefined ? undefined : fieldDefinition(context.detail.blueprint, key);
    return {
      kind: 'value',
      field,
      label: definition?.name ?? key,
      before: item === undefined ? null : customText(key, item.fields[key], context),
      after: value === null ? clearedValue() : customText(key, value, context),
    };
  }
  if (field === 'following') {
    // 現在有沒有關注不在項目的內容裡，不寫「之前」。
    return { kind: 'value', field, label: coreLabel('following'), before: null, after: coreText(field, value, context) };
  }
  if (field === 'parentKey') {
    return {
      kind: 'value',
      field,
      label: coreLabel('parentKey'),
      before: item === undefined ? null : (item.parentKey ?? t`最上層`),
      after: value === null ? t`移到最上層` : plain(value),
    };
  }
  return {
    kind: 'value',
    field,
    label: coreLabel(field),
    before: item === undefined ? null : currentCoreText(field, item, context),
    after: value === null ? clearedValue() : coreText(field, value, context),
    ...(field === 'type' ? { note: t`狀態可能會變` } : {}),
  };
}

/** 建議裡每個欄位轉成一列；專案或項目還沒讀到時沒有「現在的值」，狀態、負責人先寫原本的編號。 */
export function changeRows(
  changes: readonly ItemFieldChange[],
  detail: ProjectDetail | undefined,
  item: ItemDetail | undefined,
  planning: PlanningNames = {},
): readonly ChangeRow[] {
  const context: Context = { detail, item, planning };
  return changes.map((change) => rowFor(change, context));
}

/** 已處理的卡片只列欄位名稱：「標題、狀態、留言」。 */
export function changedLabels(changes: readonly ItemFieldChange[], detail: ProjectDetail | undefined, hasComment: boolean): string {
  const labels = changeRows(changes, detail, undefined).map((row) => row.label);
  return joinNames(hasComment ? [...labels, t`留言`] : labels);
}
