import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CheckError } from '../../api/systemVersion';
import { UPGRADE_WATCH_LIMIT_MS } from '../../api/upgradeWatch';
import { failure } from '../../test/api';
import { server } from '../../test/server';
import { exampleRun, NO_NEWER, systemVersionOf } from '../../test/systemVersion';
import { openSystemVersion, resetPoll } from './systemVersionTestKit';
import { CHECK_ERROR_TEXT, runErrorText } from './systemVersionText';

afterEach(() => {
  vi.restoreAllMocks();
  resetPoll();
});

const upgradeRegion = () => screen.getByRole('region', { name: '升級' });
const PENDING = { requestId: 'run-1', version: '0.2.0', requestedAt: '2026-11-30T03:00:00Z', requestedBy: { id: 'p', name: '範例擁有者' } };
const FINISHED_AT = '2026-11-30T03:03:00Z';

/** api 剛重新啟動：狀態在記憶體裡，更新程式還沒心跳，所以離線而且沒有執行。 */
const afterApiRestart = () => systemVersionOf({ updater: { online: false, run: null, pending: null } });

describe('版本與升級：追蹤一次升級直到有結果', () => {
  it('api 重啟後先回離線、沒有執行：繼續輪詢，之後看到已退回的結果', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'deploy' }) } }));

    // Act：重啟之後第一次讀到的是空的
    backend.state = afterApiRestart();

    // Assert：不能卡在「離線・還沒有連上過」
    expect(await screen.findByText('等待升級的結果')).toBeInTheDocument();
    expect(within(upgradeRegion()).queryByText('主機更新程式離線')).not.toBeInTheDocument();
    const reads = backend.calls.reads;
    await waitFor(() => {
      expect(backend.calls.reads).toBeGreaterThan(reads + 1);
    });

    // Act：更新程式心跳了，帶著退回的結果
    backend.state = systemVersionOf({ updater: { run: exampleRun({ state: 'rolled_back', step: null, error: 'deploy_failed', finishedAt: FINISHED_AT }) } });

    // Assert
    const last = await screen.findByRole('region', { name: '上一次升級' });
    expect(within(last).getByText(/已自動退回 0.1.0 的程式/)).toBeInTheDocument();
    expect(screen.queryByText('等待升級的結果')).not.toBeInTheDocument();
    const settled = backend.calls.reads;
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(backend.calls.reads).toBeLessThanOrEqual(settled + 1);
  });

  it('成功的情形：重啟後先空、再看到成功與新版本，出現重新整理的提示', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'verify' }) } }));
    backend.state = afterApiRestart();
    await screen.findByText('等待升級的結果');

    // Act
    backend.state = systemVersionOf({
      current: { version: '0.2.0' },
      releases: NO_NEWER,
      updater: { installedVersion: '0.2.0', run: exampleRun({ state: 'succeeded', step: null, finishedAt: FINISHED_AT }) },
    });

    // Assert
    expect(await screen.findByText('已升級到 0.2.0，重新整理頁面以載入新版的網頁。')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '上一次升級' })).toBeInTheDocument();
  });

  it('只看到別次升級的舊結果不算：還是等這一次的', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ runId: 'run-2', step: 'deploy' }) } }));

    // Act
    backend.state = systemVersionOf({ updater: { run: exampleRun({ runId: 'old-run', state: 'succeeded', step: null, finishedAt: FINISHED_AT }) } });

    // Assert
    expect(await screen.findByText('等待升級的結果')).toBeInTheDocument();
  });

  it('等待中的要求沒人接手、被作廢：說主機沒有接手', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { pending: PENDING } }));

    // Act：更新程式在線，但要求不見了、也沒有對應的執行
    backend.state = systemVersionOf({ updater: { pending: null } });

    // Assert
    expect(await screen.findByText(/主機沒有接手這次升級（逾時作廢）/)).toBeInTheDocument();
    expect(within(upgradeRegion()).getByRole('button', { name: '升級到 0.2.0' })).toBeInTheDocument();
  });

  it('api 重啟時要求也會不見：更新程式離線就不當成作廢，之後接手的執行照樣追到結果', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { pending: PENDING } }));

    // Act
    backend.state = afterApiRestart();
    await screen.findByText('等待升級的結果');
    const reads = backend.calls.reads;
    await waitFor(() => {
      expect(backend.calls.reads).toBeGreaterThan(reads + 3);
    });

    // Assert：離線的空白狀態再久也不算作廢
    expect(screen.queryByText(/逾時作廢/)).not.toBeInTheDocument();

    // Act
    backend.state = systemVersionOf({ updater: { run: exampleRun({ runId: 'run-1', state: 'rolled_back', step: null, error: 'verify_failed', finishedAt: FINISHED_AT }) } });

    // Assert
    expect(await screen.findByRole('region', { name: '上一次升級' })).toBeInTheDocument();
    expect(screen.queryByText(/逾時作廢/)).not.toBeInTheDocument();
  });

  it('自己取消等待中的要求：不是作廢，也不會一直輪詢', async () => {
    // Arrange
    const { user, backend } = await openSystemVersion(systemVersionOf({ updater: { pending: PENDING } }));

    // Act
    await user.click(screen.getByRole('button', { name: '取消升級' }));

    // Assert
    expect(await screen.findByRole('button', { name: '升級到 0.2.0' })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByText(/逾時作廢/)).not.toBeInTheDocument();
    expect(screen.queryByText('等待升級的結果')).not.toBeInTheDocument();
    const reads = backend.calls.reads;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(backend.calls.reads).toBe(reads);
  });

  it('追了超過 15 分鐘還沒有結果：停止輪詢，請到主機查看', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'deploy' }) } }));
    const realNow = Date.now.bind(Date);
    vi.spyOn(Date, 'now').mockImplementation(() => realNow() + UPGRADE_WATCH_LIMIT_MS + 1_000);

    // Act
    backend.state = afterApiRestart();

    // Assert
    expect(await screen.findByText('沒有收到結果，請到主機執行 bash scripts/ops/updater.sh status 查看。')).toBeInTheDocument();
    const reads = backend.calls.reads;
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(backend.calls.reads).toBeLessThanOrEqual(reads + 1);
  });
});

describe('版本與升級：執行中的畫面', () => {
  it('更新程式離線、執行還停在執行中：警告更新程式沒有回應', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { online: false, run: exampleRun({ step: 'pull' }) } }));

    // Assert
    expect(within(upgradeRegion()).getByText('主機更新程式沒有回應')).toBeInTheDocument();
  });

  it('更新程式在線：沒有那個警告', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'pull' }) } }));

    // Assert
    expect(within(upgradeRegion()).queryByText('主機更新程式沒有回應')).not.toBeInTheDocument();
  });

  it('目前步驟在一個一直存在的 status 裡，內容隨步驟換', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'backup' }) } }));
    const status = within(upgradeRegion()).getByRole('status');
    expect(status).toHaveTextContent('目前步驟：備份資料（升級前的備份）');

    // Act
    backend.state = systemVersionOf({ updater: { run: exampleRun({ step: 'deploy' }) } });

    // Assert：同一個元素，內容換了
    await waitFor(() => {
      expect(status).toHaveTextContent('目前步驟：遷移資料庫並啟動新版');
    });
    expect(within(upgradeRegion()).getByRole('status')).toBe(status);
  });

  it('沒有執行時 status 容器也在（內容是空的）', async () => {
    // Arrange / Act
    await openSystemVersion();

    // Assert
    expect(within(upgradeRegion()).getByRole('status')).toBeEmptyDOMElement();
  });

  it.each([
    ['deploy_failed', '遷移資料庫並啟動新版', '確認新版正常'],
    ['verify_failed', '確認新版正常', null],
  ] as const)('退回時（%s）：失敗的那一段標「失敗」，前面完成，沒走到的不列', async (error, failedText, hiddenText) => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'rollback', error }) } }));

    // Assert
    const steps = within(upgradeRegion()).getByRole('list', { name: '升級的步驟' });
    expect(within(steps).getByText(failedText).closest('li')).toHaveAttribute('data-status', 'failed');
    expect(within(steps).getByText('檢查環境與版本').closest('li')).toHaveAttribute('data-status', 'done');
    expect(within(steps).getByText('退回上一版的程式').closest('li')).toHaveAttribute('data-status', 'current');
    if (hiddenText !== null) expect(within(steps).queryByText(hiddenText)).not.toBeInTheDocument();
  });

  it('退回但不知道失敗在哪一段：只顯示退回上一版', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'rollback', error: null }) } }));

    // Assert
    const steps = within(upgradeRegion()).getByRole('list', { name: '升級的步驟' });
    expect(within(steps).getAllByRole('listitem')).toHaveLength(1);
  });
});

describe('版本與升級：送出與錯誤', () => {
  it('送出之後焦點移到等待中的提示', async () => {
    // Arrange
    const { user } = await openSystemVersion();
    await user.click(screen.getByRole('button', { name: '升級到 0.2.0' }));
    const dialog = await screen.findByRole('dialog');

    // Act
    await user.click(within(dialog).getByRole('button', { name: '升級' }));

    // Assert
    const notice = (await screen.findByText('等待主機接手')).parentElement;
    await waitFor(() => {
      expect(notice).toHaveFocus();
    });
  });

  it('已經有升級在進行（409）：對話框消失之後錯誤還留在區塊上', async () => {
    // Arrange
    const { user, backend } = await openSystemVersion();
    server.use(
      http.post('/v1/system/upgrade', () => {
        backend.state = systemVersionOf({ updater: { pending: { ...PENDING, requestedBy: { id: 'p2', name: '另一位擁有者' } } } });
        return failure(409, 'system.upgrade_in_progress', '已經有一個升級在進行。');
      }),
    );
    await user.click(screen.getByRole('button', { name: '升級到 0.2.0' }));
    const dialog = await screen.findByRole('dialog');

    // Act
    await user.click(within(dialog).getByRole('button', { name: '升級' }));

    // Assert
    expect(await within(upgradeRegion()).findByText('已經有一個升級在進行。')).toBeInTheDocument();
    expect(await within(upgradeRegion()).findByText(/另一位擁有者/)).toBeInTheDocument();
  });

  it('取消時已經被接手（409）：顯示錯誤', async () => {
    // Arrange
    const { user } = await openSystemVersion(systemVersionOf({ updater: { pending: PENDING } }));
    server.use(http.delete('/v1/system/upgrade', () => failure(409, 'system.upgrade_already_started', '升級已經開始，不能取消。')));

    // Act
    await user.click(screen.getByRole('button', { name: '取消升級' }));

    // Assert
    expect(await screen.findByText('升級已經開始，不能取消。')).toBeInTheDocument();
  });

  it('取消失敗（400）：顯示錯誤，要求還在', async () => {
    // Arrange
    const { user } = await openSystemVersion(systemVersionOf({ updater: { pending: PENDING } }));
    server.use(http.delete('/v1/system/upgrade', () => failure(400, 'system.bad_request', '取消失敗了。')));

    // Act
    await user.click(screen.getByRole('button', { name: '取消升級' }));

    // Assert
    expect(await screen.findByText('取消失敗了。')).toBeInTheDocument();
    expect(screen.getByText('等待主機接手')).toBeInTheDocument();
  });

  it('api 重新啟動（504）：說正在重新啟動', async () => {
    // Arrange
    const { backend } = await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ step: 'deploy' }) } }));

    // Act
    backend.failReadsWith = { status: 504, times: 3 };

    // Assert
    expect(await screen.findByText(/Kumi 正在重新啟動/)).toBeInTheDocument();
    expect(screen.queryByText('版本資訊載入失敗')).not.toBeInTheDocument();
  });
});

describe('版本與升級：立即檢查與檢查錯誤', () => {
  it('「立即檢查」失敗：顯示錯誤，畫面維持原狀', async () => {
    // Arrange
    const { user } = await openSystemVersion();
    server.use(http.post('/v1/system/version/check', () => failure(400, 'system.bad_request', '檢查失敗了。')));

    // Act
    await user.click(screen.getByRole('button', { name: '立即檢查' }));

    // Assert
    expect(await screen.findByText('檢查失敗了。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '立即檢查' })).toBeEnabled();
  });

  it.each(['unreachable', 'rate_limited', 'invalid_response'] as const)('上次檢查失敗（%s）：顯示對應的說明', async (checkError: CheckError) => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: { checkError } }));

    // Assert
    expect(within(screen.getByRole('region', { name: '新版本' })).getByText(CHECK_ERROR_TEXT[checkError])).toBeInTheDocument();
  });
});

describe('版本與升級：錯誤代碼的文字', () => {
  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty'])('原型上的名稱（%s）當成不認得的代碼', (code) => {
    // Act / Assert
    expect(runErrorText(code)).toBe(`其他錯誤（${code}）`);
  });

  it.each([
    ['needs_attention', /updater\.sh acknowledge/],
    ['cooldown', /一小時內/],
    ['too_many_attempts', /3 次/],
    ['image_mismatch', /映像檔和發行說明的提交對不上/],
  ] as const)('被拒絕的代碼 %s 有中文說明', (code, text) => {
    // Act / Assert
    expect(runErrorText(code)).toMatch(text);
  });

  it('認得的代碼翻成中文', () => {
    // Act / Assert
    expect(runErrorText('busy')).toBe('另一個升級或部署正在進行。');
  });
});
