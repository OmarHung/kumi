import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { formatDate, toCalendarDate } from '../../domain/dates';
import { formatInstant } from '../../domain/time';
import { signedInAs } from '../../test/api';
import { exampleMember, exampleOwner } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { COMMIT, exampleRelease, exampleRun, NO_NEWER, serveSystemVersion, serveSystemVersionFailure, systemVersionOf } from '../../test/systemVersion';
import { openSystemVersion, resetPoll, SYSTEM_PATH } from './systemVersionTestKit';
import type { SessionUser } from '../../api/types';

afterEach(resetPoll);

const exampleAdmin: SessionUser = { ...exampleOwner, personId: '0190a000-0000-7000-8000-000000000003', displayName: '範例管理員', email: 'admin@example.com', role: 'admin' };

describe('版本與升級：誰看得到', () => {
  it('擁有者的設定次導覽有「版本與升級」，頁名是 h1', async () => {
    // Arrange / Act
    await openSystemVersion();

    // Assert
    expect(screen.getByRole('heading', { level: 1, name: '版本與升級' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: '設定' })).getByRole('link', { name: '版本與升級' })).toHaveAttribute('href', SYSTEM_PATH);
  });

  it.each([
    ['管理員', exampleAdmin],
    ['一般成員', exampleMember],
  ])('%s打網址：說沒有權限、次導覽沒有入口，也不去讀版本', async (_name, user) => {
    // Arrange
    signedInAs(user);
    const backend = serveSystemVersion();

    // Act
    renderApp(SYSTEM_PATH);

    // Assert
    expect(await screen.findByText('只有組織的擁有者可以看版本與升級。')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '版本與升級' })).not.toBeInTheDocument();
    expect(backend.calls.reads).toBe(0);
  });

  it('後端回 403：說沒有權限', async () => {
    // Arrange
    signedInAs(exampleOwner);
    serveSystemVersionFailure(403, 'system.owner_only', '只有組織擁有者可以。');

    // Act
    renderApp(SYSTEM_PATH);

    // Assert
    expect(await screen.findByText('只有組織的擁有者可以看版本與升級。')).toBeInTheDocument();
  });

  it('讀取失敗（500）：顯示錯誤與重試', async () => {
    // Arrange
    signedInAs(exampleOwner);
    serveSystemVersionFailure(500, 'server.error', '壞了');

    // Act
    renderApp(SYSTEM_PATH);

    // Assert
    expect(await screen.findByText('版本資訊載入失敗')).toBeInTheDocument();
  });
});

describe('版本與升級：目前的版本', () => {
  it('發行版：版本號與更新時間，不顯示提交、建置', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ current: { updatedAt: '2026-11-30T07:40:00Z' } }));

    // Assert
    const region = screen.getByRole('region', { name: '目前的版本' });
    expect(within(region).getByText('Kumi 0.1.0')).toBeInTheDocument();
    expect(within(region).getByText('更新時間')).toBeInTheDocument();
    expect(within(region).getByText(formatInstant('2026-11-30T07:40:00Z'))).toBeInTheDocument();
    expect(within(region).queryByText(COMMIT.slice(0, 7))).not.toBeInTheDocument();
    expect(within(region).queryByText('提交')).not.toBeInTheDocument();
    expect(within(region).queryByText('建置')).not.toBeInTheDocument();
    expect(within(region).queryByText(/本機建置/)).not.toBeInTheDocument();
  });

  it('本機建置：版本號下面一行說明；有未提交的修改也寫出來', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ current: { build: 'local', dirty: true } }));

    // Assert
    const region = screen.getByRole('region', { name: '目前的版本' });
    expect(within(region).getByText(/本機建置/)).toBeInTheDocument();
    expect(within(region).getByText(/有未提交的修改/)).toBeInTheDocument();
  });

  it('沒有更新時間：寫「不明」', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ current: { updatedAt: null } }));

    // Assert
    expect(within(screen.getByRole('region', { name: '目前的版本' })).getByText('不明')).toBeInTheDocument();
  });
});

describe('版本與升級：新版本', () => {
  it('有新版：每一版列出名稱、GitHub 連結；第一版的說明用 Markdown 展開，其他的收合、按了才展開', async () => {
    // Arrange
    const { user } = await openSystemVersion();
    const region = screen.getByRole('region', { name: '新版本' });

    // Assert
    expect(within(region).getByText('有 2 個比 0.1.0 新的版本。')).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: '在 GitHub 上看 0.2.0' })).toHaveAttribute('href', 'https://github.com/example/kumi/releases/tag/v0.2.0');
    expect(await within(region).findByRole('heading', { name: '新功能' })).toBeInTheDocument();
    expect(within(region).queryByText('修正：範例問題。')).not.toBeInTheDocument();

    // Act
    await user.click(within(region).getByRole('button', { name: '0.1.5 的說明' }));

    // Assert：名稱固定，展開的狀態只交給 aria-expanded
    expect(await within(region).findByText('修正：範例問題。')).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: '0.1.5 的說明' })).toHaveAttribute('aria-expanded', 'true');
    await user.click(within(region).getByRole('button', { name: '0.1.5 的說明' }));
    expect(within(region).getByRole('button', { name: '0.1.5 的說明' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(region).queryByText('修正：範例問題。')).not.toBeInTheDocument();
  });

  it('每一版一張卡：標題、只有日期的發布時間、「在 GitHub 上看」；說明開頭重複版本號的標題拿掉', async () => {
    // Arrange
    const releases = [exampleRelease('0.2.0', { notes: '## Kumi 0.2.0\n\n- 範例功能\n' })];

    // Act
    await openSystemVersion(systemVersionOf({ releases: { newer: releases, latest: releases[0] ?? null } }));

    // Assert
    const region = screen.getByRole('region', { name: '新版本' });
    expect(await within(region).findByText('範例功能')).toBeInTheDocument();
    expect(within(region).getByRole('heading', { name: 'Kumi 0.2.0', level: 3 })).toBeInTheDocument();
    expect(within(region).queryByRole('heading', { name: 'Kumi 0.2.0', level: 4 })).not.toBeInTheDocument();
    expect(within(region).getByText(`${formatDate(toCalendarDate(new Date('2026-11-29T03:00:00Z')))} 發布`)).toBeInTheDocument();
    expect(within(region).getByRole('link', { name: '在 GitHub 上看 0.2.0' })).toHaveTextContent(/^在 GitHub 上看$/);
  });

  it('說明是空的：寫「這一版沒有寫說明」；不是 http(s) 的連結不畫', async () => {
    // Arrange
    const releases = [exampleRelease('0.2.0', { notes: '  ', url: 'javascript:alert(1)' })];

    // Act
    await openSystemVersion(systemVersionOf({ releases: { newer: releases, latest: releases[0] ?? null } }));

    // Assert
    const region = screen.getByRole('region', { name: '新版本' });
    expect(within(region).getByText('這一版沒有寫說明。')).toBeInTheDocument();
    expect(within(region).queryByRole('link', { name: '在 GitHub 上看 0.2.0' })).not.toBeInTheDocument();
  });

  it('沒有新版：寫已經是最新', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: NO_NEWER }));

    // Assert
    expect(within(screen.getByRole('region', { name: '新版本' })).getByText('目前的 0.1.0 已經是最新版本。')).toBeInTheDocument();
  });

  it('還沒檢查過', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: { checkedAt: null, newer: [], latest: null } }));

    // Assert
    const region = screen.getByRole('region', { name: '新版本' });
    expect(within(region).getByText(/還沒有檢查過/)).toBeInTheDocument();
    expect(within(region).getByText('還沒檢查過')).toBeInTheDocument();
  });

  it('檢查關掉：說明，「立即檢查」停用', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: { checkEnabled: false, checkedAt: null, newer: [], latest: null } }));

    // Assert
    const region = screen.getByRole('region', { name: '新版本' });
    expect(within(region).getByText(/版本檢查已關閉/)).toBeInTheDocument();
    expect(within(region).getByRole('button', { name: '立即檢查' })).toBeDisabled();
  });

  it.each([
    ['unreachable', /連不上 GitHub/],
    ['rate_limited', /限制了查詢次數/],
    ['invalid_response', /格式不對/],
  ] as const)('檢查失敗（%s）：各有說明', async (code, text) => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ releases: { checkError: code, newer: [], latest: null } }));

    // Assert
    expect(within(screen.getByRole('region', { name: '新版本' })).getByText(text)).toBeInTheDocument();
  });

  it('按「立即檢查」：送出檢查，畫面換成回傳的新狀態', async () => {
    // Arrange
    const { user, backend } = await openSystemVersion(systemVersionOf({ releases: NO_NEWER }));
    backend.state = systemVersionOf();

    // Act
    await user.click(screen.getByRole('button', { name: '立即檢查' }));

    // Assert
    expect(await screen.findByText('有 2 個比 0.1.0 新的版本。')).toBeInTheDocument();
    expect(backend.calls.checks).toBe(1);
  });
});

describe('版本與升級：上一次升級', () => {
  it('沒有執行過：沒有這一塊', async () => {
    // Arrange / Act
    await openSystemVersion();

    // Assert
    expect(screen.queryByRole('region', { name: '上一次升級' })).not.toBeInTheDocument();
  });

  it('成功：寫升級到哪一版與備份檔名', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ state: 'succeeded', step: null, finishedAt: '2026-11-30T03:03:00Z', backupFile: 'pre-upgrade-1.sql.gz' }) } }));

    // Assert
    const region = screen.getByRole('region', { name: '上一次升級' });
    expect(within(region).getByText('已升級到 0.2.0。')).toBeInTheDocument();
    expect(within(region).getByText('pre-upgrade-1.sql.gz')).toBeInTheDocument();
  });

  it('已退回：說已自動退回，提醒資料表不會退回', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ state: 'rolled_back', step: null, error: 'deploy_failed', finishedAt: AT_DONE, backupFile: 'pre-upgrade-2.sql.gz' }) } }));

    // Assert
    const region = screen.getByRole('region', { name: '上一次升級' });
    expect(within(region).getByText('升級到 0.2.0 失敗，已自動退回 0.1.0 的程式。')).toBeInTheDocument();
    expect(within(region).getByText('原因：新版部署失敗（資料庫遷移、啟動或就緒檢查沒過）。')).toBeInTheDocument();
    expect(within(region).getByText(/不會退回/)).toBeInTheDocument();
  });

  it('失敗：要人處理', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ state: 'failed', step: null, error: 'rollback_failed', finishedAt: AT_DONE }) } }));

    // Assert
    const region = screen.getByRole('region', { name: '上一次升級' });
    expect(within(region).getByText('升級到 0.2.0 失敗，需要人到主機上處理。')).toBeInTheDocument();
    expect(within(region).getByText(/退回上一版的程式也失敗了/)).toBeInTheDocument();
  });

  it('被拒絕：什麼都沒改；不認得的錯誤代碼顯示「其他錯誤（代碼）」', async () => {
    // Arrange / Act
    await openSystemVersion(systemVersionOf({ updater: { run: exampleRun({ state: 'rejected', step: null, error: 'new_thing', finishedAt: AT_DONE }) } }));

    // Assert
    const region = screen.getByRole('region', { name: '上一次升級' });
    expect(within(region).getByText('沒有開始升級到 0.2.0：什麼都沒有改。')).toBeInTheDocument();
    expect(within(region).getByText('原因：其他錯誤（new_thing）')).toBeInTheDocument();
  });
});

const AT_DONE = '2026-11-30T03:03:00Z';
