import { msg, t } from '@lingui/core/macro';
import { lazyLabels } from '../i18n/lazyLabels';
import type { FieldDefinition, ProjectBlueprint } from '../api/blueprint';
import type { FieldValue, Member } from '../api/types';
import { listSeparator } from './listText';
import { findItemType } from './blueprint';
import { formatDate } from './dates';
import { formatNumber as formatLocaleNumber } from '../i18n/format';

/** 核心欄位在錯誤的 path 與轉換的 requireFields 裡用的名字。 */
export const CORE_FIELD_LABELS = lazyLabels<string>({
  title: msg`標題`,
  type: msg({ message: '類型', context: '核心欄位' }),
  state: msg({ message: '狀態', context: '核心欄位' }),
  assignee: msg`負責人`,
  priority: msg`優先度`,
  start_date: msg`開始日`,
  due_date: msg`到期日`,
  estimate: msg`估計`,
  parent: msg`上層項目`,
  cycle: msg`週期`,
  milestone: msg`里程碑`,
  description: msg`說明`,
});

export function fieldDefinition(
  blueprint: ProjectBlueprint,
  fieldKey: string,
): FieldDefinition | undefined {
  return blueprint.fields.find((field) => field.key === fieldKey);
}

/** 欄位的顯示名稱：核心欄位用中文，自訂欄位用藍圖的名稱，都不是時原樣顯示。 */
export function fieldLabel(blueprint: ProjectBlueprint, path: string): string {
  return CORE_FIELD_LABELS[path] ?? fieldDefinition(blueprint, path)?.name ?? path;
}

export function typeHasField(blueprint: ProjectBlueprint, typeKey: string, fieldKey: string): boolean {
  return findItemType(blueprint, typeKey)?.fields?.includes(fieldKey) ?? false;
}

/** 沒有設 parents 的類型只能放在最上層（後端回 item.parent_not_allowed）。 */
export function typeAllowsParent(blueprint: ProjectBlueprint, typeKey: string): boolean {
  return (findItemType(blueprint, typeKey)?.parents ?? []).length > 0;
}

export function anyTypeHasParents(blueprint: ProjectBlueprint): boolean {
  return blueprint.itemTypes.some((itemType) => (itemType.parents ?? []).length > 0);
}

const NUMBER_OPTIONS: Intl.NumberFormatOptions = { maximumFractionDigits: 6 };

function formatCurrency(value: number, currency: string | undefined): string {
  if (currency === undefined) {
    return formatLocaleNumber(value, NUMBER_OPTIONS);
  }
  try {
    return formatLocaleNumber(value, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  } catch {
    // 藍圖的幣別代碼由後端驗證；萬一瀏覽器不認得，至少把數字和代碼都顯示出來。
    return `${formatLocaleNumber(value, NUMBER_OPTIONS)} ${currency}`;
  }
}

export function formatNumber(value: number): string {
  return formatLocaleNumber(value, NUMBER_OPTIONS);
}

function optionName(definition: FieldDefinition, key: string): string {
  return definition.options?.find((option) => option.key === key)?.name ?? key;
}

/** Array.isArray 認不出唯讀陣列的型別，用這個收窄成多選的值。 */
export function isOptionList(value: FieldValue | undefined): value is readonly string[] {
  return Array.isArray(value);
}

/** 單選是一個 key，多選是 key 的陣列；兩種都轉成陣列處理。 */
export function optionKeys(value: FieldValue): readonly string[] {
  return isOptionList(value) ? value : [String(value)];
}

function formatList(definition: FieldDefinition, value: FieldValue): string {
  return optionKeys(value)
    .map((key) => optionName(definition, key))
    .join(listSeparator());
}

/**
 * 成員欄位的值是人員編號，名字從成員清單找；被移出專案的人已經不在清單裡、找不到名字，就這樣稱呼他。
 * 負責人不一樣：伺服器回的就帶名字。
 */
export function notAMember(): string {
  return t`不是成員的人`;
}

function formatPerson(value: FieldValue, members: readonly Member[]): string {
  return members.find((member) => member.personId === value)?.displayName ?? notAMember();
}

/** 自訂欄位的值轉成文字，給畫面與輔助科技用。沒有值是空字串（勾選是「否」）。 */
export function formatFieldValue(
  definition: FieldDefinition,
  value: FieldValue | undefined,
  members: readonly Member[],
): string {
  if (definition.type === 'checkbox') {
    return value === true ? t({ message: '是', comment: '勾選欄位的值' }) : t({ message: '否', comment: '勾選欄位的值' });
  }
  if (value === undefined) {
    return '';
  }
  switch (definition.type) {
    case 'single_select':
    case 'multi_select':
      return formatList(definition, value);
    case 'date':
      return formatDate(String(value));
    case 'number':
      return typeof value === 'number' ? formatNumber(value) : String(value);
    case 'currency':
      return typeof value === 'number' ? formatCurrency(value, definition.currency) : String(value);
    case 'person':
      return formatPerson(value, members);
    default:
      return String(value);
  }
}

/** 連結欄位只把 http 與 https 做成可以點的連結；其他寫法（javascript: 之類）只當文字。 */
export function safeHttpUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? value : undefined;
  } catch {
    return undefined;
  }
}
