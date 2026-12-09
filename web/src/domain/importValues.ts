import { t } from '@lingui/core/macro';
import type { FieldOption, ProjectBlueprint } from '../api/blueprint';
import type { CalendarDate, Priority } from '../api/types';
import { listSeparator } from './listText';
import { PRIORITY_LABELS } from './labels';
import { findItemType, workflowForType } from './blueprint';

/**
 * 匯入時把一格文字轉成伺服器要的值（PM-4b）。純函式：轉得了回 value 與給預覽看的 display，
 * 轉不了回一句說明（不含列號與欄位名稱，由呼叫端組成「第 5 列「負責人」：…」）。呼叫端先處理空白的格子。
 */
export type Converted<T> =
  | { readonly ok: true; readonly value: T; readonly display: string }
  | { readonly ok: false; readonly message: string };

/** 專案成員，加上人員清單裡的 Email（讀不到人員清單時是 null）。 */
export interface ImportMember {
  readonly personId: string;
  readonly displayName: string;
  readonly email: string | null;
}

export interface NamedRef {
  readonly id: string;
  readonly name: string;
}

function good<T>(value: T, display: string): Converted<T> {
  return { ok: true, value, display };
}

function bad(message: string): Converted<never> {
  return { ok: false, message };
}

/** 比對名稱用：前後空白、全形半形、大小寫不計。 */
export function fold(text: string): string {
  return text.trim().normalize('NFKC').toLowerCase();
}

const TAB = 9;
const LINE_FEED = 10;
const CARRIAGE_RETURN = 13;
const LAST_CONTROL = 31;
const DELETE_CHAR = 127;

/** PostgreSQL 不收 NUL，其他控制字元也一律擋（CLAUDE.md）；allowed 是可以留的（說明的換行與 tab）。 */
function hasControlCharacter(text: string, allowed: readonly number[]): boolean {
  return Array.from(text).some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return (code <= LAST_CONTROL || code === DELETE_CHAR) && !allowed.includes(code);
  });
}

/** 一行的文字（標題、文字與連結欄位）：不能有換行與控制字元。 */
export function convertSingleLine(raw: string): Converted<string> {
  const text = raw.trim();
  return hasControlCharacter(text, []) ? bad(t`不能有換行或控制字元`) : good(text, text);
}

/** 多行的文字（說明、長文字欄位）：換行統一成 \n，其他控制字元不收。 */
export function convertMultiLine(raw: string): Converted<string> {
  const text = raw.replace(/\r\n|\r/g, '\n').trim();
  return hasControlCharacter(text, [TAB, LINE_FEED, CARRIAGE_RETURN]) ? bad(t`不能有控制字元`) : good(text, text);
}

const CURRENCY_PREFIX = /^(?:NT\$|NTD|TWD|USD|US\$|RMB|CNY|JPY|[$¥￥€£])\s*/i;
const CURRENCY_SUFFIX = /\s*元$/;
const THOUSANDS_PATTERN = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/** 數字與金額：去掉千分位、空白與幣別符號（NT$、$、元…）。 */
export function convertNumber(raw: string): Converted<number> {
  const stripped = raw
    .normalize('NFKC')
    .trim()
    .replace(CURRENCY_PREFIX, '')
    .replace(CURRENCY_SUFFIX, '')
    .replace(/\s/g, '');
  // 逗號只當千分位：1,234 與 1,234.5 可以，3,5 這種（歐洲的小數點、手誤）不收，免得悄悄變成 35。
  const unseparated = stripped.includes(',') ? stripped.replace(/,/g, '') : stripped;
  const isValid = stripped.includes(',') ? THOUSANDS_PATTERN.test(stripped) : NUMBER_PATTERN.test(stripped);
  const shown = raw.trim();
  if (!isValid) return bad(t`「${shown}」不是數字`);
  return good(Number(unseparated), unseparated);
}

const DATE_PATTERN = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** 日期：YYYY-MM-DD、YYYY/MM/DD、YYYY/M/D；要是真的有這一天（2 月 30 日不行）。 */
export function convertDate(raw: string): Converted<CalendarDate> {
  const match = DATE_PATTERN.exec(raw.normalize('NFKC').trim());
  const [, year, month, day] = match ?? [];
  if (year === undefined || month === undefined || day === undefined) {
    const shown = raw.trim();
    return bad(t`「${shown}」不是日期，請用 YYYY-MM-DD 或 YYYY/MM/DD`);
  }
  const check = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  const isReal = check.getUTCFullYear() === Number(year) && check.getUTCMonth() === Number(month) - 1 && check.getUTCDate() === Number(day);
  const shown = raw.trim();
  if (!isReal) return bad(t`「${shown}」沒有這一天`);
  const value = `${year}-${pad(Number(month))}-${pad(Number(day))}`;
  return good(value, value);
}

/** 檔案裡可以寫的優先度名稱：英文代號與繁中名稱是資料，另外也收目前語系的名稱（見 priorityOf）。 */
const PRIORITY_NAMES: Readonly<Record<string, Priority>> = {
  none: 'none',
  未設定: 'none', // i18n-ignore：匯入檔裡的繁中名稱
  low: 'low',
  低: 'low', // i18n-ignore：匯入檔裡的繁中名稱
  medium: 'medium',
  中: 'medium', // i18n-ignore：匯入檔裡的繁中名稱
  high: 'high',
  高: 'high', // i18n-ignore：匯入檔裡的繁中名稱
  urgent: 'urgent',
  緊急: 'urgent', // i18n-ignore：匯入檔裡的繁中名稱
};

function priorityOf(raw: string): Priority | undefined {
  const text = fold(raw);
  const fromTable = PRIORITY_NAMES[text];
  if (fromTable !== undefined) return fromTable;
  return (Object.keys(PRIORITY_LABELS) as Priority[]).find((key) => fold(PRIORITY_LABELS[key]) === text);
}

export function convertPriority(raw: string): Converted<Priority> {
  const priority = priorityOf(raw);
  if (priority === undefined) {
    const shown = raw.trim();
    const choices = (Object.keys(PRIORITY_LABELS) as Priority[]).map((key) => PRIORITY_LABELS[key]).join(listSeparator());
    return bad(t`「${shown}」不是優先度，可以是：${choices}`);
  }
  return good(priority, PRIORITY_LABELS[priority]);
}

// i18n-ignore：匯入檔裡表示勾選與否的值，是資料
const TRUE_VALUES = new Set(['true', 'yes', 'y', '是', '1', 'v', '✓', '✔', '☑']);
// i18n-ignore：匯入檔裡表示勾選與否的值，是資料
const FALSE_VALUES = new Set(['false', 'no', 'n', '否', '0']);

export function convertCheckbox(raw: string): Converted<boolean> {
  const text = fold(raw);
  if (TRUE_VALUES.has(text)) return good(true, t({ message: '是', comment: '勾選欄位的值' }));
  if (FALSE_VALUES.has(text)) return good(false, t({ message: '否', comment: '勾選欄位的值' }));
  const shown = raw.trim();
  return bad(t`「${shown}」不是勾選的值，可以是：是、否、true、false、1、0`);
}

function findOption(options: readonly FieldOption[], raw: string): FieldOption | undefined {
  const text = fold(raw);
  return options.find((option) => fold(option.name) === text || fold(option.key) === text);
}

export function convertOption(raw: string, options: readonly FieldOption[]): Converted<string> {
  const option = findOption(options, raw);
  const shown = raw.trim();
  return option === undefined ? bad(t`「${shown}」不是這個欄位的選項`) : good(option.key, option.name);
}

const LIST_SEPARATOR = /[,，、;；]/;

/** 多選：用逗號、頓號、分號分開；每一項都要找得到，重複的只算一次。 */
export function convertMultiOptions(raw: string, options: readonly FieldOption[]): Converted<readonly string[]> {
  const names = raw.split(LIST_SEPARATOR).map((part) => part.trim()).filter((part) => part !== '');
  const found = names.map((name) => ({ name, option: findOption(options, name) }));
  const missing = found.find((entry) => entry.option === undefined);
  if (missing !== undefined) {
    const shown = missing.name;
    return bad(t`「${shown}」不是這個欄位的選項`);
  }
  const chosen = found.flatMap((entry) => (entry.option === undefined ? [] : [entry.option]));
  const unique = chosen.filter((option, index) => chosen.findIndex((other) => other.key === option.key) === index);
  return good(unique.map((option) => option.key), unique.map((option) => option.name).join(listSeparator()));
}

/** 成員（負責人、成員欄位）：名稱或 Email；同名的兩個人要改用 Email。 */
export function convertMember(raw: string, members: readonly ImportMember[]): Converted<string> {
  const text = fold(raw);
  const byEmail = members.filter((member) => member.email !== null && fold(member.email) === text);
  const matches = byEmail.length > 0 ? byEmail : members.filter((member) => fold(member.displayName) === text);
  const [first] = matches;
  const shown = raw.trim();
  if (first === undefined) return bad(t`找不到「${shown}」這個成員`);
  const count = matches.length;
  if (count > 1) return bad(t`有 ${count} 位成員叫「${shown}」，請改用 Email`);
  return good(first.personId, first.displayName);
}

/** 週期、里程碑：名稱（專案裡不重複）。 */
export function convertNamed(raw: string, noun: string, list: readonly NamedRef[]): Converted<string> {
  const text = fold(raw);
  const found = list.find((entry) => fold(entry.name) === text);
  const shown = raw.trim();
  return found === undefined ? bad(t`找不到「${shown}」這個${noun}`) : good(found.id, found.name);
}

const ITEM_KEY_PATTERN = /^[A-Z][A-Z0-9]*-[1-9]\d*$/;

/** 上層項目：項目編號，例如 WEB-12（只檢查寫法，在不在由伺服器檢查）。 */
export function convertItemKey(raw: string): Converted<string> {
  const key = raw.normalize('NFKC').trim().toUpperCase();
  const shown = raw.trim();
  return ITEM_KEY_PATTERN.test(key) ? good(key, key) : bad(t`「${shown}」不是項目編號（例如 WEB-12）`);
}

export function convertType(raw: string, blueprint: ProjectBlueprint): Converted<string> {
  const text = fold(raw);
  const found = blueprint.itemTypes.find((type) => fold(type.name) === text || fold(type.key) === text);
  const shown = raw.trim();
  return found === undefined ? bad(t`找不到「${shown}」這個類型`) : good(found.key, found.name);
}

/** 狀態：名稱或 key，要在這個類型的流程裡。 */
export function convertState(raw: string, blueprint: ProjectBlueprint, typeKey: string): Converted<string> {
  const type = findItemType(blueprint, typeKey);
  const workflow = workflowForType(blueprint, typeKey);
  if (type === undefined || workflow === undefined) return bad(t`要先有可用的類型才能檢查狀態`);
  const text = fold(raw);
  const found = workflow.states.find((state) => fold(state.name) === text || fold(state.key) === text);
  const shown = raw.trim();
  const typeName = type.name;
  if (found === undefined) return bad(t`「${shown}」不是「${typeName}」流程裡的狀態`);
  return good(found.key, found.name);
}
