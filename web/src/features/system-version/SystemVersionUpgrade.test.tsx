import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failure } from '../../test/api';
import { server } from '../../test/server';
import { exampleRun, NO_NEWER, systemVersionOf } from '../../test/systemVersion';
import { openSystemVersion, resetPoll } from './systemVersionTestKit';
import * as reload from '../../lib/reloadPage';

afterEach(resetPoll);

const upgradeRegion = () => screen.getByRole('region', { name: '升級' });

describe('版本與升級：更新程式的狀態', () => {
  it('沒設定：說明怎麼設定，給安裝指令與手動升級的做法，沒有升級鈕', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { configured: false, online: false, lastSeenAt: null, installState: null, installedVersion: null } }));

    // Assert
    const region = upgradeRegion();
    expect(within(region).getByText('主機更新程式還沒設定')).toBeInTheDocument();
    expect(within(region).getByText('bash scripts/ops/updater.sh install')).toBeInTheDocument();
    expect(within(region).getByText(/手動升級/)).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: /^升級到/ })).not.toBeInTheDocument();
  });

  it('離線：寫最後一次看到的時間，沒有升級鈕', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { online: false } }));

    // Assert
    const region = upgradeRegion();
    expect(within(region).getByText('主機更新程式離線')).toBeInTheDocument();
    expect(within(region).getByText(/最後一次看到是 2026\/11\/30/)).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: /^升級到/ })).not.toBeInTheDocument();
  });

  it('離線而且從沒連過', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { online: false, lastSeenAt: null, installState: null } }));

    // Assert
    expect(within(upgradeRegion()).getByText(/還沒有連上過/)).toBeInTheDocument();
  });

  it.each([
    ['not_git', /不是 git clone/],
    ['dirty', /未提交的修改/],
    ['not_release', /不是發行版的提交/],
    ['unknown', /還沒回報安裝目錄/],
    [null, /還沒回報安裝目錄/],
  ] as const)('安裝目錄不能一鍵升級（%s）：說原因，沒有升級鈕', async (installState, text) => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { installState } }));

    // Assert
    const region = upgradeRegion();
    expect(within(region).getByText('這個安裝不能一鍵升級')).toBeInTheDocument();
    expect(within(region).getByText(text)).toBeInTheDocument();
    expect(within(region).queryByRole('button', { name: /^升級到/ })).not.toBeInTheDocument();
  });

  it('就緒但沒有新版：沒有升級鈕', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: NO_NEWER }));

    // Assert
    expect(within(upgradeRegion()).getByText('目前沒有可以升級的新版本。')).toBeInTheDocument();
    expect(within(upgradeRegion()).queryByRole('button', { name: /^升級到/ })).not.toBeInTheDocument();
  });

  it('就緒、檢查關著：不能升級', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: { checkEnabled: false } }));

    // Assert
    expect(within(upgradeRegion()).getByText('版本檢查關閉時不能一鍵升級。')).toBeInTheDocument();
    expect(within(upgradeRegion()).queryByRole('button', { name: /^升級到/ })).not.toBeInTheDocument();
  });

  it('就緒、有新版：按鈕升到最新的那一版', async () => {
    // Arrange / Act
    await openSystemVersion();

    // Assert
    expect(within(upgradeRegion()).getByRole('button', { name: '升級到 0.2.0' })).toBeEnabled();
  });
});

describe('版本與升級：升級的流程', () => {
  it('按升級：先跳確認對話框，說清楚做什麼；取消不送出', async () => {
    // Arrange
    const { user, backend } = await openSystemVersion();

    // Act
    await user.click(screen.getByRole('button', { name: '升級到 0.2.0' }));

    // Assert
    const dialog = await screen.findByRole('dialog', { name: '升級到 0.2.0？' });
    expect(within(dialog).getByText(/先備份資料/)).toBeInTheDocument();
    expect(within(dialog).getByText(/中斷約一到三分鐘/)).toBeInTheDocument();
    expect(within(dialog).getByText(/不會退回/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '取消' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(backend.calls.upgrades).toHaveLength(0);
  });

  it('確認：送出版本，換成「等待主機接手」，可以取消', async () => {
    // Arrange
    const { user, backend } = await openSystemVersion();
    await user.click(screen.getByRole('button', { name: '升級到 0.2.0' }));
    const dialog = await screen.findByRole('dialog');

    // Act
    await user.click(within(dialog).getByRole('button', { name: '升級' }));

    // Assert
    expect(await screen.findByText('等待主機接手')).toBeInTheDocument();
    expect(backend.calls.upgrades).toEqual(['0.2.0']);
    expect(screen.getByText(/最多等兩分鐘/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '升級到 0.2.0' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '取消升級' }));
    expect(await screen.findByRole('button', { name: '升級到 0.2.0' })).toBeInTheDocument();
    expect(backend.calls.cancels).toBe(1);
  });

  it('送出被擋（409）：錯誤留在對話框裡', async () => {
    // Arrange
    const { user } = await openSystemVersion();
    server.use(http.post('/v1/system/upgrade', () => failure(409, 'system.updater_offline', '更新程式離線了。')));
    await user.click(screen.getByRole('button', { name: '升級到 0.2.0' }));
    const dialog = await screen.findByRole('dialog');

    // Act
    await user.click(within(dialog).getByRole('button', { name: '升級' }));

    // Assert
    expect(await within(dialog).findByText('更新程式離線了。')).toBeInTheDocument();
  });

  it('已經有等待中的要求（別人按的）：一開始就顯示等待中，沒有升級鈕', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { pending: { requestId: 'r', version: '0.2.0', requestedAt: '2026-11-30T03:00:00Z', requestedBy: { id: 'p', name: '另一位擁有者' } } } }));

    // Assert
    expect(within(upgradeRegion()).getByText(/另一位擁有者/)).toBeInTheDocument();
    expect(within(upgradeRegion()).queryByRole('button', { name: /^升級到/ })).not.toBeInTheDocument();
  });

  it('執行中：步驟清單標出目前的步驟，輪詢跟上進度，到成功後出現重新整理的提示與上一次升級', async () => {
    // Arrange
    const reloadSpy = vi.spyOn(reload, 'reloadPage').mockImplementation(() => undefined);
    const { user, backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'backup' }) } }));
    const steps = within(upgradeRegion()).getByRole('list', { name: '升級的步驟' });
    expect(within(steps).getByText('備份資料（升級前的備份）').closest('li')).toHaveAttribute('data-status', 'current');
    expect(within(steps).getByText('檢查環境與版本').closest('li')).toHaveAttribute('data-status', 'done');
    expect(within(steps).getByText('確認新版正常').closest('li')).toHaveAttribute('data-status', 'todo');

    // Act：進度前進
    backend.state = systemVersionOf({ updater: { run: exampleRun({ step: 'deploy' }) } });

    // Assert
    await waitFor(() => {
      expect(within(steps).getByText('遷移資料庫並啟動新版').closest('li')).toHaveAttribute('data-status', 'current');
    });

    // Act：升級完，api 已經是新版
    backend.state = systemVersionOf({
      current: { version: '0.2.0' },
      releases: NO_NEWER,
      updater: { installedVersion: '0.2.0', run: exampleRun({ state: 'succeeded', step: null, finishedAt: '2026-11-30T03:03:00Z', backupFile: 'pre-upgrade-3.sql.gz' }) },
    });

    // Assert
    expect(await screen.findByText('已升級到 0.2.0，重新整理頁面以載入新版的網頁。')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '上一次升級' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '重新整理頁面' }));
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['連不上', 'network'],
    ['502', 502],
    ['503', 503],
  ] as const)('api 重新啟動（%s）：說正在重新啟動、繼續輪詢，回來之後接上，不跳錯誤也不當成登出', async (_name, status) => {
    // Arrange
    const { backend, router } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'deploy' }) } }));
    const readsBefore = backend.calls.reads;

    // Act
    backend.failReadsWith = { status, times: 3 };

    // Assert：重新啟動的提示出現，畫面上原來的內容還在
    expect(await screen.findByText(/Kumi 正在重新啟動/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: '升級的步驟' })).toBeInTheDocument();
    expect(screen.queryByText('版本資訊載入失敗')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/system');

    // Act：回來了，已經是新版
    backend.state = systemVersionOf({
      current: { version: '0.2.0' },
      releases: NO_NEWER,
      updater: { run: exampleRun({ state: 'succeeded', step: null, finishedAt: '2026-11-30T03:03:00Z' }) },
    });

    // Assert
    expect(await screen.findByText('已升級到 0.2.0，重新整理頁面以載入新版的網頁。')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText(/Kumi 正在重新啟動/)).not.toBeInTheDocument();
    });
    expect(backend.calls.reads).toBeGreaterThan(readsBefore + 3);
    expect(router.state.location.pathname).toBe('/system');
  });

  it('不在執行中也沒有等待中：不輪詢', async () => {
    // Arrange
    const { backend } = await openSystemVersion();
    const reads = backend.calls.reads;

    // Act
    await new Promise((resolve) => setTimeout(resolve, 250));

    // Assert
    expect(backend.calls.reads).toBe(reads);
  });
});
