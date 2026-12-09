import { t } from '@lingui/core/macro';
import type { AccountNotice, AccountNoticeToken } from '../../api/notificationTypes';
import { SCOPE_OPTIONS } from '../account/accessTokenText';
import { listSeparator } from '../../domain/listText';

/** 帳號通知連到的頁面：「設定 → 命令列與整合」，撤銷權杖與授權都在那裡。 */
export const ACCOUNT_NOTICE_PATH = '/account/integrations';

/** 收件匣的列與提示的第二行：這一類通知的名字（項目的通知這個位置是項目的編號與標題）。 */
export function accountNoticeLabel(): string {
  return t`帳號安全`;
}

/** 範圍的說法和「存取權杖」頁一樣；不認得的（之後新增的）照原名，不讓人看不到有這一項。 */
export function scopeText(scopes: readonly string[]): string {
  const labels: ReadonlyMap<string, string> = new Map(SCOPE_OPTIONS.map((option) => [option.scope, option.label]));
  return scopes.map((scope) => labels.get(scope) ?? scope).join(listSeparator());
}

/** 名稱、引號與範圍放在同一句翻譯裡，各語言的引號與空格才排得對。 */
function oneTokenSentence({ name, scopes }: AccountNoticeToken): string {
  if (scopes.length === 0) return t`建立了存取權杖「${name}」`;
  const scopeNames = scopeText(scopes);
  return t`建立了存取權杖「${name}」（${scopeNames}）`;
}

function tokensSentence(account: AccountNotice): string {
  const [only] = account.tokens;
  if (account.tokens.length === 1 && only !== undefined) return oneTokenSentence(only);
  const tokenCount = account.tokens.length;
  return t`建立了 ${tokenCount} 把存取權杖`;
}

function eventSentence(account: AccountNotice): string {
  switch (account.event) {
    case 'access_token_created':
      return tokensSentence(account);
    case 'cli_login_tokens_issued': {
      const tokenCount = account.tokens.length;
      const { machineName } = account;
      return machineName === null ? t`命令列登入，建立了 ${tokenCount} 把存取權杖` : t`命令列在「${machineName}」登入，建立了 ${tokenCount} 把存取權杖`;
    }
    case 'oauth_app_authorized': {
      const clientName = account.clientName ?? t`AI 用戶端`;
      return t`授權了「${clientName}」連到你的帳號`;
    }
    case 'cli_login_code_reused': {
      const revokedTokens = account.revokedTokens;
      return t`登入碼被重複使用，已撤銷 ${revokedTokens} 把存取權杖`;
    }
    case 'local_agent_machine_added': {
      const { machineName } = account;
      return machineName === null ? t`本機代理第一次從新的電腦登記` : t`本機代理第一次從新的電腦「${machineName}」登記`;
    }
  }
}

/** 一句話（沒有做事的人：做事的就是你自己）：「建立了存取權杖「CI」（讀取項目、修改項目），從 203.0.113.5」。 */
export function accountNoticeSentence(account: AccountNotice): string {
  const sentence = eventSentence(account);
  const { sourceAddress } = account;
  return sourceAddress === null ? sentence : t`${sentence}，從 ${sourceAddress}`;
}
