import { msg, t } from '@lingui/core/macro';
import type { LocalEngineKind } from '../../api/aiTypes';
import type { HostAgent, HostAgentState, HostAgentWarning, HostBilling, HostEngineReadiness, HostSource, HostSourceStatus, HostUsageTotals } from '../../api/hostAgentTypes';
import { COMMAND_NAME } from '../../config/product';
import { formatNumber } from '../../i18n/format';
import { lazyLabels } from '../../i18n/lazyLabels';
import { formatInstant, formatRelativeTime } from '../../domain/time';
import { OPTION_LABELS } from '../ai/aiLabels';

/** 主機上的兩個引擎，畫面上固定這個順序。 */
export const HOST_ENGINES: readonly LocalEngineKind[] = ['claude_code', 'codex'];

/** 指令裡的引擎名稱（kumi host login claude-code）。 */
const ENGINE_COMMAND_NAMES: Readonly<Record<LocalEngineKind, string>> = { claude_code: 'claude-code', codex: 'codex' };

export const engineLabel = (engine: LocalEngineKind): string => OPTION_LABELS[engine];

/** 在主機上執行的指令（docker compose 的 ai-worker 服務）。 */
export const PAIR_COMMAND = `docker compose exec -it ai-worker ${COMMAND_NAME} host pair`;

export function loginCommand(engine: LocalEngineKind): string {
  return `docker compose exec -it ai-worker ${COMMAND_NAME} host login ${ENGINE_COMMAND_NAMES[engine]}`;
}

/** 登入的說明：只能用計費給組織的帳號，訂閱帳號依條款不能共用。 */
export function loginRule(engine: LocalEngineKind): string {
  return engine === 'claude_code'
    ? t`只能用 Anthropic Console（API 用量計費）登入。Claude 的訂閱帳號依條款不能給全組織共用，登入了會被拒絕並登出。`
    : t`只能用 OpenAI API 金鑰登入。ChatGPT 的訂閱帳號依條款不能給全組織共用，登入了會被拒絕並登出。`;
}

export const HOST_AGENTS_NOTE = msg`全組織共用。Kumi 主機上的 Claude Code／Codex，成員不必自己安裝。只收 API 計費的登入，訂閱依條款不能共用。`;

export const SOURCES_NOTE = msg`成員在 AI 助理選得到的引擎、模型與用量上限；打開「開放給成員使用」才選得到。`;

const AGENT_STATE_TEXT = lazyLabels<HostAgentState>({
  awaiting_pairing: msg`等待配對`,
  active: msg`已配對`,
  disabled: msg({ message: '已停用', comment: '主機代理的狀態' }),
});

/** 代理的狀態（文字，不靠顏色）：等待配對／在線／離線（最後在 N 分鐘前）／已停用。now 由呼叫端給（最近一次讀到的時間）。 */
export function agentStatusText(agent: HostAgent, now: number): string {
  if (agent.state === 'awaiting_pairing' || agent.state === 'disabled') return AGENT_STATE_TEXT[agent.state];
  if (agent.online) return t`在線`;
  if (agent.lastSeenAt === null) return t`離線`;
  const lastSeen = formatRelativeTime(agent.lastSeenAt, now);
  return t`離線（最後在 ${lastSeen}）`;
}

export const READINESS_TEXT = lazyLabels<HostEngineReadiness>({
  ready: msg`可以接工作`,
  not_installed: msg`沒裝`,
  version_unsupported: msg`版本不支援`,
  not_logged_in: msg`需要登入`,
  not_authorized: msg`需要擁有者重新授權`,
  billing_not_shareable: msg`訂閱帳號不能共用`,
});

export const BILLING_TEXT = lazyLabels<HostBilling>({
  api: msg`API 用量計費`,
  subscription: msg({ message: '訂閱', comment: '計費方式：訂閱帳號' }),
  unknown: msg`計費方式不明`,
});

const SOURCE_STATUS_TEXT = lazyLabels<HostSourceStatus>({
  ready: msg`可以使用`,
  disabled: msg({ message: '已停用', comment: '主機來源的狀態' }),
  agent_unavailable: msg`主機代理不能用`,
  agent_offline: msg`主機離線`,
  engine_unavailable: msg`引擎不能用`,
  quota_reached: msg`已用到上限`,
});

/** 來源的狀態；伺服器有說明時接在後面。 */
export function sourceStatusText(source: HostSource): string {
  const base = SOURCE_STATUS_TEXT[source.status];
  const statusMessage = source.statusMessage;
  return statusMessage === null || statusMessage === '' ? base : t`${base}：${statusMessage}`;
}

export const formatCount = (value: number): string => formatNumber(value);

/** 「12 則 · 輸入 1,200 · 輸出 300 token」。 */
export function usageSummary(totals: HostUsageTotals): string {
  const requests = formatCount(totals.requests);
  const inputTokens = formatCount(totals.inputTokens);
  const outputTokens = formatCount(totals.outputTokens);
  return t`${requests} 則 · 輸入 ${inputTokens} · 輸出 ${outputTokens} token`;
}

/** 「12 則（完成 10、失敗 1、中斷 1）」：用量表的一列。 */
export function outcomeSummary(totals: HostUsageTotals): string {
  const requests = formatCount(totals.requests);
  const completed = formatCount(totals.completed);
  const failed = formatCount(totals.failed);
  const stopped = formatCount(totals.stopped);
  return t`${requests} 則（完成 ${completed}、失敗 ${failed}、中斷 ${stopped}）`;
}

/** 擁有者設的上限能設多大（和 AiRules 同一份數字）。 */
export const MAX_REQUEST_LIMIT = 1_000_000;
export const MAX_TOKEN_LIMIT = 100_000_000_000;

/**
 * 機器憑證的到期說明。有警告時不寫（警告已經說了憑證的狀況，再寫日期會互相矛盾）；
 * 日期過了寫「已於 … 過期」；「會自動換新」只在啟用、在線的代理才承諾（worker 在線時才會換）。
 */
export function credentialExpiryText(agent: HostAgent, now: number): string | null {
  if (agent.credentialExpiresAt === null) return null;
  if (agent.warning !== null) return null;
  const when = formatInstant(agent.credentialExpiresAt);
  if (Date.parse(agent.credentialExpiresAt) <= now) return t`機器憑證已於 ${when} 過期`;
  const renews = agent.state === 'active' && agent.online;
  return renews ? t`機器憑證 ${when} 到期，會在到期前自動換新` : t`機器憑證 ${when} 到期`;
}

/** 要擁有者處理的狀況：一句話說發生什麼事、要做什麼（三種都是重新配對）。 */
export function warningText(warning: HostAgentWarning): string {
  switch (warning.kind) {
    case 'other_machine': {
      const machineName = warning.machineName;
      if (machineName === null || machineName === '') return t`有另一台電腦拿這台的憑證登記，已拒絕。憑證可能外流，請重新配對。`;
      return t`有另一台電腦（${machineName}）拿這台的憑證登記，已拒絕。憑證可能外流，請重新配對。`;
    }
    case 'paired_by_former_owner':
      return t`配對這台的人已經不是擁有者，請由現在的擁有者重新配對。`;
    case 'credential_expired':
      return t`憑證過期了，請重新配對。`;
  }
}
