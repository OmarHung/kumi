import { useMutation, useQuery, useQueryClient, type Query } from '@tanstack/react-query';
import { apiRequest, isApiError } from './http';
import { queryKeys } from './queryKeys';
import type { Instant } from './types';

/**
 * 後台的版本檢查與一鍵升級（internal/HANDOFF-server-upgrade.md 第 5.1 節）：
 * 只有組織擁有者、只能用 Cookie（非擁有者 403 system.owner_only）。
 */
export type BuildKind = 'release' | 'local';

export interface CurrentVersion {
  readonly version: string;
  /** 40 碼的提交編號；不是從 git 建置的是 null。 */
  readonly commit: string | null;
  readonly sourceDate: Instant | null;
  readonly build: BuildKind;
  /** 建置時工作目錄有未提交的修改。 */
  readonly dirty: boolean;
}

export interface ReleaseInfo {
  readonly version: string;
  readonly name: string;
  /** GitHub 上的發行說明（Markdown，別人寫的內容）。 */
  readonly notes: string;
  readonly publishedAt: Instant;
  readonly url: string;
}

export type CheckError = 'unreachable' | 'rate_limited' | 'invalid_response';

export interface ReleaseStatus {
  readonly checkEnabled: boolean;
  readonly checkedAt: Instant | null;
  readonly checkError: CheckError | null;
  readonly releasesUrl: string;
  readonly latest: ReleaseInfo | null;
  /** 比目前新的版本，新的在前，最多 10 個。 */
  readonly newer: readonly ReleaseInfo[];
}

/** 更新程式回報的安裝目錄狀態；null 是從沒連過。 */
export type InstallState = 'ready' | 'not_git' | 'dirty' | 'not_release' | 'unknown';

export type UpgradeRunState = 'running' | 'succeeded' | 'failed' | 'rolled_back' | 'rejected';

export type UpgradeStep = 'preflight' | 'backup' | 'fetch' | 'pull' | 'switch' | 'deploy' | 'verify' | 'rollback';

export interface UpgradeRun {
  readonly runId: string;
  readonly fromVersion: string;
  readonly toVersion: string;
  readonly state: UpgradeRunState;
  readonly step: UpgradeStep | null;
  /** 更新程式的錯誤代碼；網頁不認得的照字串顯示。 */
  readonly error: string | null;
  readonly startedAt: Instant;
  readonly finishedAt: Instant | null;
  readonly backupFile: string | null;
}

export interface PendingUpgrade {
  readonly requestId: string;
  readonly version: string;
  readonly requestedAt: Instant;
  readonly requestedBy: { readonly id: string; readonly name: string };
}

export interface UpdaterStatus {
  readonly configured: boolean;
  readonly online: boolean;
  readonly lastSeenAt: Instant | null;
  readonly installState: InstallState | null;
  readonly installedVersion: string | null;
  readonly pending: PendingUpgrade | null;
  readonly run: UpgradeRun | null;
}

export interface SystemVersion {
  readonly current: CurrentVersion;
  readonly releases: ReleaseStatus;
  readonly updater: UpdaterStatus;
}

const BASE = '/v1/system';

/** 執行中或等待中，每 3 秒重抓。 */
export const SYSTEM_VERSION_POLL_MS = 3_000;

const HTTP_BAD_GATEWAY = 502;
const HTTP_UNAVAILABLE = 503;
const HTTP_GATEWAY_TIMEOUT = 504;

export function getSystemVersion(signal?: AbortSignal): Promise<SystemVersion> {
  return apiRequest<SystemVersion>(`${BASE}/version`, { signal });
}

/** 距離上一次檢查不到 60 秒時伺服器不再問 GitHub，直接回目前的。 */
export function checkSystemVersion(): Promise<SystemVersion> {
  return apiRequest<SystemVersion>(`${BASE}/version/check`, { method: 'POST' });
}

/** 202。409：更新程式沒設定、離線、安裝目錄不能升級、已經有升級、版本不在最近一次檢查的清單裡；422 版本格式不對。 */
export function requestUpgrade(version: string): Promise<{ readonly requestId: string }> {
  return apiRequest<{ readonly requestId: string }>(`${BASE}/upgrade`, { method: 'POST', body: { version } });
}

/** 取消還沒被接手的要求（沒有要求也是成功）；已經被接手 409 system.upgrade_already_started。 */
export function cancelUpgrade(): Promise<null> {
  return apiRequest<null>(`${BASE}/upgrade`, { method: 'DELETE' });
}

/**
 * api 重新啟動時請求會失敗：連不上（status 0）或前面的代理回 502／503／504。
 * 這不是登出也不是壞掉，頁面說「正在重新啟動」並繼續輪詢。
 */
export function isRestartingError(error: unknown): boolean {
  if (!isApiError(error)) return false;
  return error.status === 0 || error.status === HTTP_BAD_GATEWAY || error.status === HTTP_UNAVAILABLE || error.status === HTTP_GATEWAY_TIMEOUT;
}

/** 有等待中的要求、執行中、或 api 正在重新啟動時要一直重抓。 */
export function shouldPollSystemVersion(data: SystemVersion | undefined, error: unknown): boolean {
  if (isRestartingError(error)) return true;
  return data !== undefined && (data.updater.pending !== null || data.updater.run?.state === 'running');
}

let pollMs = SYSTEM_VERSION_POLL_MS;

/** 測試縮短輪詢的間隔（null 還原）。 */
export function setSystemVersionPollForTests(ms: number | null): void {
  pollMs = ms ?? SYSTEM_VERSION_POLL_MS;
}

function pollInterval(query: Query<SystemVersion, Error, SystemVersion>): number | false {
  return shouldPollSystemVersion(query.state.data, query.state.error) ? pollMs : false;
}

export function useSystemVersion() {
  // retry: false：重新啟動期間的失敗由頁面自己說明並照輪詢的節奏再試，不要疊上預設的重試延遲。
  return useQuery({
    queryKey: queryKeys.systemVersion,
    queryFn: ({ signal }) => getSystemVersion(signal),
    refetchInterval: pollInterval,
    retry: false,
  });
}

export function useCheckSystemVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: checkSystemVersion,
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.systemVersion, data);
    },
  });
}

export function useRequestUpgrade() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: requestUpgrade,
    // 成功或失敗都重讀：409 多半是狀態已經變了（別人先按了、更新程式剛離線）。
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.systemVersion }),
  });
}

export function useCancelUpgrade() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelUpgrade,
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.systemVersion }),
  });
}
