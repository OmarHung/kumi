import type { SystemVersion, UpgradeRun } from './systemVersion';

/** 看過等待中或執行中的升級之後，最多追這麼久（毫秒）：之後說沒有收到結果。 */
export const UPGRADE_WATCH_LIMIT_MS = 15 * 60 * 1000;

/** 連續看到幾次「要求不見了而且更新程式在線」才判定作廢（一次可能剛好卡在心跳之間）。 */
export const VOID_CONFIRM_READS = 2;

export type UpgradeWatchPhase = 'idle' | 'watching' | 'done' | 'voided' | 'timedOut';

/**
 * 頁面對「這一次升級」的記憶（不可變）。api 升級時會重新啟動，回來後第一次讀到的是
 * `online: false`、`run: null`（狀態在記憶體裡，要等更新程式下一次心跳才補回），所以光看「現在有沒有
 * pending／running」會太早停止輪詢，永遠看不到退回或失敗的結果。
 */
export interface UpgradeWatch {
  readonly phase: UpgradeWatchPhase;
  readonly startedAt: number;
  /** 看過的等待中要求編號（更新程式接手後，執行的 runId 就是它）。 */
  readonly requestId: string | null;
  /** 看過的執行中的 runId。 */
  readonly runId: string | null;
  /** 連續幾次讀到「要求不見、沒有對應的執行、更新程式在線」。 */
  readonly vanishedReads: number;
}

export const IDLE_WATCH: UpgradeWatch = { phase: 'idle', startedAt: 0, requestId: null, runId: null, vanishedReads: 0 };

const FINISHED_STATES: ReadonlySet<UpgradeRun['state']> = new Set(['succeeded', 'failed', 'rolled_back', 'rejected']);

export function isWatching(watch: UpgradeWatch): boolean {
  return watch.phase === 'watching';
}

function isOurs(run: UpgradeRun, watch: UpgradeWatch): boolean {
  return run.runId === watch.runId || run.runId === watch.requestId;
}

function observe(watch: UpgradeWatch, updater: SystemVersion['updater']): UpgradeWatch {
  const running = updater.run?.state === 'running' ? updater.run : null;
  return {
    ...watch,
    requestId: updater.pending?.requestId ?? watch.requestId,
    runId: running?.runId ?? watch.runId,
  };
}

/**
 * 作廢的判斷：看過等待中的要求、從沒看過它在執行，之後連續讀到沒有 pending、沒有對應的執行，
 * 而且更新程式在線。api 重新啟動時 pending 也會消失，但那時 `online` 是 false（要等心跳），
 * 或執行很快就補回來（心跳帶著 runId，不符合這個條件）；所以要求「在線」加「連續兩次」才算作廢。
 */
function isVanished(watch: UpgradeWatch, updater: SystemVersion['updater']): boolean {
  if (watch.requestId === null || watch.runId !== null) return false;
  if (updater.pending !== null || !updater.online) return false;
  return updater.run?.state !== 'running';
}

/** 每讀到一份成功的回應就推進一次。純函式：現在的時間由呼叫的人給。 */
export function advanceWatch(prev: UpgradeWatch, data: SystemVersion, now: number): UpgradeWatch {
  const { updater } = data;
  const isActive = updater.pending !== null || updater.run?.state === 'running';
  if (prev.phase !== 'watching') {
    if (!isActive) return prev;
    return observe({ ...IDLE_WATCH, phase: 'watching', startedAt: now }, updater);
  }
  const seen = observe(prev, updater);
  if (updater.run !== null && FINISHED_STATES.has(updater.run.state) && isOurs(updater.run, seen)) {
    return { ...seen, phase: 'done', vanishedReads: 0 };
  }
  if (now - seen.startedAt >= UPGRADE_WATCH_LIMIT_MS) return { ...seen, phase: 'timedOut' };
  if (!isVanished(seen, updater)) return { ...seen, vanishedReads: 0 };
  const vanishedReads = seen.vanishedReads + 1;
  return vanishedReads >= VOID_CONFIRM_READS ? { ...seen, phase: 'voided', vanishedReads } : { ...seen, vanishedReads };
}
