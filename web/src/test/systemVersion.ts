import { http, HttpResponse } from 'msw';
import type { ReleaseInfo, SystemVersion, UpdaterStatus, UpgradeRun } from '../api/systemVersion';
import { failure, ok } from './api';
import { server } from './server';

const AT = '2026-11-30T03:00:00Z';
const OWNER = { id: 'p-owner', name: '範例擁有者' } as const;

export const COMMIT = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

export function exampleRelease(version: string, overrides: Partial<ReleaseInfo> = {}): ReleaseInfo {
  return {
    version,
    name: `Kumi ${version}`,
    notes: `## 新功能\n\n- 範例功能 ${version}\n`,
    publishedAt: '2026-11-29T03:00:00Z',
    url: `https://github.com/example/kumi/releases/tag/v${version}`,
    ...overrides,
  };
}

export function exampleRun(overrides: Partial<UpgradeRun> = {}): UpgradeRun {
  return {
    runId: 'run-1',
    fromVersion: '0.1.0',
    toVersion: '0.2.0',
    state: 'running',
    step: 'backup',
    error: null,
    startedAt: AT,
    finishedAt: null,
    backupFile: null,
    ...overrides,
  };
}

export function updaterOf(overrides: Partial<UpdaterStatus> = {}): UpdaterStatus {
  return { configured: true, online: true, lastSeenAt: AT, installState: 'ready', installedVersion: '0.1.0', pending: null, run: null, ...overrides };
}

/** 預設：0.1.0 的發行版，有 0.2.0 與 0.1.5 兩個新版，更新程式在線、可以一鍵升級。 */
export function systemVersionOf(overrides: { readonly current?: Partial<SystemVersion['current']>; readonly releases?: Partial<SystemVersion['releases']>; readonly updater?: Partial<UpdaterStatus> } = {}): SystemVersion {
  const newer = [exampleRelease('0.2.0'), exampleRelease('0.1.5', { notes: '修正：範例問題。' })];
  return {
    current: { version: '0.1.0', commit: COMMIT, sourceDate: '2026-11-20T10:00:00+08:00', build: 'release', dirty: false, updatedAt: '2026-11-30T07:40:00Z', ...overrides.current },
    releases: { checkEnabled: true, checkedAt: AT, checkError: null, releasesUrl: 'https://github.com/example/kumi/releases', latest: newer[0] ?? null, newer, ...overrides.releases },
    updater: updaterOf(overrides.updater),
  };
}

export const NO_NEWER = { newer: [], latest: exampleRelease('0.1.0') } as const;

export interface SystemVersionBackend {
  state: SystemVersion;
  /** 下一次 GET 要整個失敗（連不上或 502、503）：次數用完才回正常的。 */
  failReadsWith: { status: number | 'network'; times: number } | null;
  readonly calls: { reads: number; checks: number; upgrades: string[]; cancels: number };
}

/** 假的版本與升級端點：改 backend.state 就是改伺服器上的狀態，輪詢會讀到。 */
export function serveSystemVersion(initial: SystemVersion = systemVersionOf()): SystemVersionBackend {
  const backend: SystemVersionBackend = { state: initial, failReadsWith: null, calls: { reads: 0, checks: 0, upgrades: [], cancels: 0 } };
  server.use(
    http.get('/v1/system/version', () => {
      backend.calls.reads += 1;
      const fail = backend.failReadsWith;
      if (fail !== null && fail.times > 0) {
        fail.times -= 1;
        return fail.status === 'network' ? HttpResponse.error() : new HttpResponse('<html>bad gateway</html>', { status: fail.status });
      }
      return ok(backend.state as never);
    }),
    http.post('/v1/system/version/check', () => {
      backend.calls.checks += 1;
      return ok(backend.state as never);
    }),
    http.post('/v1/system/upgrade', async ({ request }) => {
      const body = (await request.json()) as { version: string };
      backend.calls.upgrades.push(body.version);
      backend.state = { ...backend.state, updater: { ...backend.state.updater, pending: { requestId: 'req-1', version: body.version, requestedAt: AT, requestedBy: OWNER } } };
      return ok({ requestId: 'req-1' }, 202);
    }),
    http.delete('/v1/system/upgrade', () => {
      backend.calls.cancels += 1;
      backend.state = { ...backend.state, updater: { ...backend.state.updater, pending: null } };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return backend;
}

export function serveSystemVersionFailure(status: number, code: string, message: string): void {
  server.use(http.get('/v1/system/version', () => failure(status, code, message)));
}
