import { msg, t } from '@lingui/core/macro';
import type { AuditEvent, AuditOutcome } from '../../api/audit';
import { COMMAND_NAME } from '../../config/product';
import { ORGANIZATION_ROLE_LABELS } from '../../domain/labels';
import { lazyLabels } from '../../i18n/lazyLabels';
import { scopeText } from '../inbox/accountNoticeText';
import { listSeparator } from '../../domain/listText';

export const AUDIT_OUTCOME_LABELS = lazyLabels<AuditOutcome>({
  succeeded: msg({ message: '成功', context: '稽核紀錄的結果' }),
  failed: msg({ message: '失敗', context: '稽核紀錄的結果' }),
});

/** 失敗的原因（details.reason），每一種動作共用；不認得的照原字串。 */
const FAILURE_REASONS = lazyLabels<string>({
  incorrect_password: msg`目前的密碼不對`,
  confirmation_mismatch: msg`確認碼不符`,
  origin_mismatch: msg`來源和核准時不同`,
  verifier_mismatch: msg`驗證碼不符`,
});

function roleLabel(role: string | undefined): string | null {
  if (role === undefined) return null;
  return (ORGANIZATION_ROLE_LABELS as Readonly<Record<string, string>>)[role] ?? role;
}

/** 細項裡有值的才寫；括號接在動作後面。沒有細項時回空字串。 */
function parenthesized(parts: readonly (string | null)[]): string {
  const present = parts.filter((part): part is string => part !== null && part !== '');
  if (present.length === 0) return '';
  // 細項之間的分隔符號，各語言自己決定怎麼分
  const list = present.join(listSeparator());
  return t`（${list}）`;
}

function countPart(value: string | undefined, label: (count: number) => string): string | null {
  const count = Number(value);
  return value !== undefined && Number.isInteger(count) && count > 0 ? label(count) : null;
}

/** 細項裡的範圍是空白隔開的 `items:read items:write`；說法和「存取權杖」頁、收件匣同一份，不認得的照原字串。 */
function scopesLabel(scopes: string | undefined): string | null {
  const list = (scopes ?? '').split(/\s+/).filter((scope) => scope !== '');
  return list.length === 0 ? null : scopeText(list);
}

/** 細項裡的名稱：空的當作沒有。名稱和引號要放在同一句翻譯裡，各語言的引號與空格才排得對。 */
function nameOf(name: string | undefined): string | null {
  return name === undefined || name === '' ? null : name;
}

type Describe = (event: AuditEvent) => string;

/** 動作代碼（對外合約）對成中文說明；細項（details）有的才補。 */
function describers(): Readonly<Record<string, Describe>> {
  return {
  sign_in: () => t`登入成功`,
  password_changed: ({ details }) => {
    const extra = parenthesized([
      countPart(details.signedOutSessions, (count) => t`登出其他裝置 ${count} 個`),
      countPart(details.revokedAccessTokens, (count) => t`撤銷存取權杖 ${count} 把`),
    ]);
    return t`改密碼${extra}`;
  },
  other_sessions_signed_out: () => t`登出其他裝置`,
  password_reset: () => t`重設密碼`,
  account_disabled: () => t`停用帳號`,
  account_enabled: () => t`啟用帳號`,
  role_changed: ({ details }) => {
    const [from, to] = [roleLabel(details.from), roleLabel(details.to)];
    return from === null || to === null ? t`改角色` : t`改角色（從 ${from} 到 ${to}）`;
  },
  person_created: ({ details }) => {
    const extra = parenthesized([roleLabel(details.role)]);
    return t`新增人員${extra}`;
  },
  ...tokenDescribers(),
  };
}

/** 存取權杖、命令列登入與 AI 用戶端授權的說明。 */
function tokenDescribers(): Readonly<Record<string, Describe>> {
  return {
  access_token_created: ({ details }) => {
    const name = nameOf(details.tokenName);
    const extra = parenthesized([scopesLabel(details.scopes)]);
    return name === null ? t`建立存取權杖${extra}` : t`建立存取權杖「${name}」${extra}`;
  },
  access_token_revoked: ({ details }) => {
    const name = nameOf(details.tokenName);
    return name === null ? t`撤銷存取權杖` : t`撤銷存取權杖「${name}」`;
  },
  cli_login_approved: ({ details }) => {
    const extra = parenthesized([details.machine ?? null]);
    return t`核准 ${COMMAND_NAME} 登入${extra}`;
  },
  cli_login_redeemed: () => t`兌換 ${COMMAND_NAME} 登入成功`,
  cli_login_code_reused: ({ details }) => {
    const extra = parenthesized([countPart(details.revokedTokens, (count) => t`撤銷存取權杖 ${count} 把`)]);
    return t`登入碼被重複使用${extra}`;
  },
  oauth_authorized: ({ details }) => {
    const client = nameOf(details.client);
    const extra = parenthesized([details.clientHost ?? null]);
    return client === null ? t`授權 AI 用戶端${extra}` : t`授權 AI 用戶端「${client}」${extra}`;
  },
  oauth_grant_revoked: ({ details }) => {
    const client = nameOf(details.client);
    return client === null ? t`撤銷 AI 用戶端授權` : t`撤銷 AI 用戶端授權「${client}」`;
  },
  };
}

/** 失敗時用的動作名稱：「改密碼失敗（目前的密碼不對）」。成功的說明帶著成功才有的細項，失敗時不能沿用。 */
function failedActionNames(): Readonly<Record<string, string>> {
  return {
    sign_in: t`登入`,
    password_changed: t`改密碼`,
    other_sessions_signed_out: t`登出其他裝置`,
    password_reset: t`重設密碼`,
    account_disabled: t`停用帳號`,
    account_enabled: t`啟用帳號`,
    role_changed: t`改角色`,
    person_created: t`新增人員`,
    access_token_created: t`建立存取權杖`,
    access_token_revoked: t`撤銷存取權杖`,
    cli_login_approved: t`核准 ${COMMAND_NAME} 登入`,
    cli_login_redeemed: t`兌換 ${COMMAND_NAME} 登入`,
    cli_login_code_reused: t`重複使用登入碼`,
    oauth_authorized: t`授權 AI 用戶端`,
    oauth_grant_revoked: t`撤銷 AI 用戶端授權`,
  };
}

function failureText(event: AuditEvent): string {
  const reason = event.details.reason;
  const name = failedActionNames()[event.action] ?? event.action;
  const reasons = FAILURE_REASONS as Readonly<Record<string, string | undefined>>;
  const extra = parenthesized([reason === undefined ? null : (reasons[reason] ?? reason)]);
  return t`${name}失敗${extra}`;
}

/** 一筆稽核紀錄的中文說明；失敗的每一種動作都寫出原因；不認得的動作（之後新增的）照原字串，不讓人看不到有這件事。 */
export function auditActionText(event: AuditEvent): string {
  if (event.outcome === 'failed') return failureText(event);
  return describers()[event.action]?.(event) ?? event.action;
}
