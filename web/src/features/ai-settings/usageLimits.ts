import { t } from '@lingui/core/macro';
import type { AiConnection, AiMonthUsage, AiSettings, AiUsageLimits } from '../../api/aiTypes';
import { MAX_REQUEST_LIMIT, MAX_TOKEN_LIMIT } from '../host-agents/hostAgentText';
import { formatNumber } from '../../i18n/format';

/** 空字串是不限。數字欄位照輸入的字存，送出時才轉。 */
export interface LimitsDraft {
  readonly dailyRequestsPerPerson: string;
  readonly monthlyRequests: string;
  readonly monthlyTokens: string;
}

export type LimitField = keyof LimitsDraft;

/** 畫面上的順序（送出有問題時焦點移到第一個）。 */
export const LIMIT_FIELDS: readonly LimitField[] = ['dailyRequestsPerPerson', 'monthlyRequests', 'monthlyTokens'];

export type LimitErrors = Readonly<Partial<Record<LimitField, string>>>;

const MAXIMUMS: Readonly<Record<LimitField, number>> = {
  dailyRequestsPerPerson: MAX_REQUEST_LIMIT,
  monthlyRequests: MAX_REQUEST_LIMIT,
  monthlyTokens: MAX_TOKEN_LIMIT,
};

const text = (value: number | null): string => (value === null ? '' : String(value));

export function draftFromLimits(limits: AiUsageLimits): LimitsDraft {
  return {
    dailyRequestsPerPerson: text(limits.dailyRequestsPerPerson),
    monthlyRequests: text(limits.monthlyRequests),
    monthlyTokens: text(limits.monthlyTokens),
  };
}

function parseLimit(value: string, max: number): number | null | 'invalid' {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (!/^\d+$/.test(trimmed)) return 'invalid';
  const parsed = Number(trimmed);
  return parsed >= 1 && parsed <= max ? parsed : 'invalid';
}

function rangeMessage(max: number): string {
  const maximum = formatNumber(max);
  return t`填 1 到 ${maximum} 的整數，留白是不限`;
}

/** 送出前的檢查（和後端同一套範圍；真正的檢查還是後端）。 */
export function validateLimits(draft: LimitsDraft): LimitErrors {
  const errors: Partial<Record<LimitField, string>> = {};
  for (const field of LIMIT_FIELDS) {
    if (parseLimit(draft[field], MAXIMUMS[field]) === 'invalid') errors[field] = rangeMessage(MAXIMUMS[field]);
  }
  return errors;
}

function limitOf(field: LimitField, draft: LimitsDraft): number | null {
  const parsed = parseLimit(draft[field], MAXIMUMS[field]);
  return parsed === 'invalid' ? null : parsed;
}

/** 草稿通過 validateLimits 之後換成要送的內容。 */
export function limitsFromDraft(draft: LimitsDraft): AiUsageLimits {
  return {
    dailyRequestsPerPerson: limitOf('dailyRequestsPerPerson', draft),
    monthlyRequests: limitOf('monthlyRequests', draft),
    monthlyTokens: limitOf('monthlyTokens', draft),
  };
}

export function sameLimits(a: LimitsDraft, b: LimitsDraft): boolean {
  return LIMIT_FIELDS.every((field) => a[field].trim() === b[field].trim());
}

/** 「已用 12 / 上限 1,000」；不限時只寫已用。unit 是算則數還是算 token（單位的位置各語言不同，所以整句分開寫）。 */
export function usageText(used: number, limit: number | null, unit: 'requests' | 'tokens'): string {
  const usedText = formatNumber(used);
  const limitText = limit === null ? '' : formatNumber(limit);
  if (unit === 'requests') {
    return limit === null ? t`這個月已用 ${usedText} 則（不限）` : t`這個月已用 ${usedText} 則，上限 ${limitText} 則`;
  }
  return limit === null ? t`這個月已用 ${usedText} token（不限）` : t`這個月已用 ${usedText} token，上限 ${limitText} token`;
}

/** 三個用量上限欄位的名稱。 */
export function limitLabel(field: LimitField): string {
  switch (field) {
    case 'dailyRequestsPerPerson':
      return t`每人每天最多（則）`;
    case 'monthlyRequests':
      return t`全組織每月最多（則）`;
    case 'monthlyTokens':
      return t`全組織每月 token 上限`;
  }
}

/** 欄位下面的說明：這個月已用多少（token 那一欄多一句擋的時機）。 */
export function limitHint(field: LimitField, settings: AiSettings): string {
  const usage: AiMonthUsage = settings.monthUsage;
  switch (field) {
    case 'dailyRequestsPerPerson':
      return t`依組織的時區算一天`;
    case 'monthlyRequests':
      return usageText(usage.requests, settings.limits.monthlyRequests, 'requests');
    case 'monthlyTokens': {
      const used = usageText(usage.tokens, settings.limits.monthlyTokens, 'tokens');
      return t`${used}；到了上限之後的下一則才擋`;
    }
  }
}

/** 連線卡片上的「本月」用量一行。 */
export function connectionUsageText(usage: AiConnection['usage']): string {
  const replies = formatNumber(usage.replies);
  const inputTokens = formatNumber(usage.inputTokens);
  const outputTokens = formatNumber(usage.outputTokens);
  return t`本月 ${replies} 則回覆 · 輸入 ${inputTokens} · 輸出 ${outputTokens} token`;
}
