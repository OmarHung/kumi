import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import type { AccessToken, AccessTokenScope, Instant } from '../../api/types';
import { formatDate, toCalendarDate } from '../../domain/dates';
import { formatRelativeTime } from '../../domain/time';
import { listSeparator } from '../../domain/listText';

export interface ScopeOption {
  readonly scope: AccessTokenScope;
  readonly label: string;
  /** 勾選框旁邊的一句說明：這個範圍能做什麼。 */
  readonly description: string;
}

/** 範圍的名稱（對外的值是合約，internal/HANDOFF-pat-cli.md 第 4 節）與說明；順序就是畫面上的順序。 */
// label 與 description 用 getter：模組載入時還不知道語系，讀的時候才翻譯（形狀不變，呼叫端照舊讀 option.label）。
function scopeOption(scope: AccessTokenScope, label: MessageDescriptor, description: MessageDescriptor): ScopeOption {
  return {
    scope,
    get label() {
      return i18n._(label);
    },
    get description() {
      return i18n._(description);
    },
  };
}

export const SCOPE_OPTIONS: readonly ScopeOption[] = [
  scopeOption('items:read', msg`讀取項目`, msg`看專案、項目、網站、活動、我的工作與人員。`),
  scopeOption('items:write', msg`修改項目`, msg`新增、修改、刪除項目，改狀態與類型，留言，改網站與連結。`),
  scopeOption('blueprint:read', msg`讀取設定`, msg`匯出專案的設定（CLI 裡叫 blueprint），預覽與查看變更集。`),
  scopeOption('blueprint:write', msg`修改設定`, msg`送出、套用與退回變更集；專案改名、封存與取消封存。`),
  scopeOption('agent:run', msg`本機代理`, msg`讓這台電腦的 Claude Code／Codex 接網頁的 AI 助理。`),
];

/** 建立時預設勾選的範圍：本機代理是專門用途（AI 帳號頁的「本機代理」有一鍵建立的），不預設勾。 */
export const DEFAULT_SCOPES: readonly AccessTokenScope[] = ['items:read', 'items:write', 'blueprint:read', 'blueprint:write'];

/** 範圍的名稱，讀的時候才取（語系可能在載入之後才決定）。 */
function scopeLabel(scope: AccessTokenScope): string {
  return SCOPE_OPTIONS.find((option) => option.scope === scope)?.label ?? scope;
}

/** 本機代理的權杖不能同時改項目（引擎拿得到它），所以這兩個不能在同一把裡；伺服器也擋，這裡先停用，不讓人勾出會被退回的組合。 */
const EXCLUSIVE_SCOPES: Readonly<Partial<Record<AccessTokenScope, AccessTokenScope>>> = {
  'agent:run': 'items:write',
  'items:write': 'agent:run',
};

/** 另一個互斥的範圍已經勾著時，這一項停用的原因與解法（接在說明後面，由呼叫端補空白）：預設就勾著「修改項目」，本機代理一開始是停用的，要告訴人先取消哪一個。沒有衝突回 null。 */
export function scopeConflictNote(scope: AccessTokenScope, selected: readonly AccessTokenScope[]): string | null {
  const other = EXCLUSIVE_SCOPES[scope];
  if (other === undefined || !selected.includes(other)) return null;
  const scopeName = scopeLabel(scope);
  const otherName = scopeLabel(other);
  return t`要勾選「${scopeName}」，請先取消「${otherName}」：這兩個不能放在同一把。`;
}

/** 範圍名稱的清單：每個語系自己決定分隔符號（中文用頓號，不用 Intl 的「和」，名稱本身常帶「和」字）。 */
export function joinScopeNames(names: readonly string[]): string {
  const separator = listSeparator();
  return names.join(separator);
}

/** 清單上的範圍：項目與設定的四種都有時寫「全部」（本機代理另外接在後面），其他照順序列出名稱。 */
export function scopesText(scopes: readonly AccessTokenScope[]): string {
  const labels = (list: readonly AccessTokenScope[]) => SCOPE_OPTIONS.filter((option) => list.includes(option.scope)).map((option) => option.label);
  if (!DEFAULT_SCOPES.every((scope) => scopes.includes(scope))) return joinScopeNames(labels(scopes));
  return joinScopeNames([t`全部`, ...labels(scopes.filter((scope) => !DEFAULT_SCOPES.includes(scope)))]);
}

export interface ExpiryChoice {
  readonly value: string;
  readonly label: string;
  readonly days: number;
}

/** 期限的選項；網頁預設 90 天。伺服器不收不過期的權杖，所以沒有「不過期」。 */
function expiryChoice(value: string, days: number, label: MessageDescriptor): ExpiryChoice {
  return {
    value,
    days,
    get label() {
      return i18n._(label);
    },
  };
}

export const EXPIRY_CHOICES: readonly ExpiryChoice[] = [
  expiryChoice('30', 30, msg`30 天`),
  expiryChoice('90', 90, msg`90 天`),
  expiryChoice('365', 365, msg`1 年`),
];

export const DEFAULT_EXPIRY = '90';

/** 本機代理（agent:run）的權杖最長幾天：伺服器擋超過的（422 expiresInDays），選單先只給到這裡。 */
export const AGENT_EXPIRY_MAX_DAYS = 90;

const DEFAULT_EXPIRY_DAYS = Number(DEFAULT_EXPIRY);

/** 選項的天數；對不到（不該發生）時用預設的 90 天，不送出伺服器會退回的值。 */
export function expiryDays(value: string): number {
  return EXPIRY_CHOICES.find((choice) => choice.value === value)?.days ?? DEFAULT_EXPIRY_DAYS;
}

/** 勾了本機代理時期限的選項只到 90 天；其他是全部。 */
export function expiryChoicesFor(scopes: readonly AccessTokenScope[]): readonly ExpiryChoice[] {
  return scopes.includes('agent:run') ? EXPIRY_CHOICES.filter((choice) => choice.days <= AGENT_EXPIRY_MAX_DAYS) : EXPIRY_CHOICES;
}

/** 目前選的期限在這些範圍下還能不能選。 */
export function isExpiryAllowed(value: string, scopes: readonly AccessTokenScope[]): boolean {
  return expiryChoicesFor(scopes).some((choice) => choice.value === value);
}

export function isExpired(token: AccessToken, now: number): boolean {
  return token.expiresAt !== null && Date.parse(token.expiresAt) <= now;
}

/** 日期（使用者所在地的日曆日）；解析不了的原樣回傳。 */
export function dayText(at: Instant): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? at : formatDate(toCalendarDate(date));
}

export function lastUsedText(token: AccessToken, now: number): string {
  return token.lastUsedAt === null ? t`還沒用過` : formatRelativeTime(token.lastUsedAt, now);
}

/** 清單上「最後使用」的整句：「還沒用過」或「5 小時前用過」。 */
export function lastUsedSentence(token: AccessToken, now: number): string {
  if (token.lastUsedAt === null) return lastUsedText(token, now);
  const relativeTime = lastUsedText(token, now);
  return t`${relativeTime}用過`;
}

/** 清單上「到期」的整句：「不過期」或「日期 到期」。 */
export function expiryDueText(token: AccessToken): string {
  if (token.expiresAt === null) return expiryText(token);
  const day = expiryText(token);
  return t`${day} 到期`;
}

/** 到期的字：不過期（舊的權杖才有）、日期；已過期的另外標（AccessTokenExpiry）。 */
export function expiryText(token: AccessToken): string {
  return token.expiresAt === null ? t`不過期` : dayText(token.expiresAt);
}

/** 「撤銷」按鈕的名稱：帶上開頭，同名的兩把才分得出來。 */
export function revokeLabel(token: AccessToken): string {
  const tokenName = token.name;
  const prefix = prefixText(token);
  return t`撤銷「${tokenName}」（${prefix}）`;
}

/** 開頭幾個字加省略號：明文的其餘部分畫面上不會再出現。 */
export function prefixText(token: AccessToken): string {
  return `${token.displayPrefix}…`;
}
