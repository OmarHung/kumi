import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reportServerBuild, resetBuildStatusForTests } from '../../api/buildStatus';
import { ModalFrame } from '../../components/Dialog/ModalFrame';
import * as reload from '../../lib/reloadPage';
import { StaleBuildNotice } from './StaleBuildNotice';

const OWN = '0123456789abcdef';
const NEWER = 'fedcba9876543210';
const NEWEST = 'aaaaaaaaaaaaaaaa';

/** 真的 ModalFrame（isBackgroundInert）：和項目的浮動視窗同一套，背後沒有豁免標記的東西會標 inert。 */
function ModalStub() {
  const [isOpen, setIsOpen] = useState(true);
  return (
    <>
      <main id="page-body">頁面</main>
      {isOpen && (
        <ModalFrame labelledBy="stub-title" isBackgroundInert>
          <h2 id="stub-title">浮動視窗</h2>
          <button
            type="button"
            onClick={() => {
              setIsOpen(false);
            }}
          >
            關掉視窗
          </button>
        </ModalFrame>
      )}
    </>
  );
}

function renderNotice(path = '/my-work', extra?: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StaleBuildNotice />
      {extra}
    </MemoryRouter>,
  );
}

describe('StaleBuildNotice', () => {
  let meta: HTMLMetaElement;
  beforeEach(() => {
    resetBuildStatusForTests();
    meta = document.createElement('meta');
    meta.name = 'kumi-build';
    meta.content = OWN;
    document.head.append(meta);
  });
  afterEach(() => {
    meta.remove();
    resetBuildStatusForTests();
  });

  it('沒有新版時什麼都不顯示', () => {
    renderNotice();
    expect(screen.queryByText(/Kumi 已經更新了/)).not.toBeInTheDocument();
  });

  it('伺服器換版之後顯示提示與兩個按鈕', async () => {
    // Arrange
    renderNotice();

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(await screen.findByText('Kumi 已經更新了。重新整理這個頁面，才會用到新的版本。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新整理' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '稍後' })).toBeInTheDocument();
  });

  it('提示在一直掛著的 polite live region 裡、不佔 status 的角色、不搶焦點', async () => {
    // Arrange
    renderNotice();

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    const text = await screen.findByText('Kumi 已經更新了。重新整理這個頁面，才會用到新的版本。');
    expect(text.closest('[aria-live]')).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it('按「重新整理」重新載入頁面', async () => {
    // Arrange
    const reloadSpy = vi.spyOn(reload, 'reloadPage').mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderNotice();
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    await user.click(await screen.findByRole('button', { name: '重新整理' }));

    // Assert
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('按「稍後」收起來，同一個編號不再出現，換了編號才再出現', async () => {
    // Arrange
    const user = userEvent.setup();
    renderNotice();
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    await user.click(await screen.findByRole('button', { name: '稍後' }));
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(screen.queryByText(/Kumi 已經更新了/)).not.toBeInTheDocument();
    act(() => {
      reportServerBuild(NEWEST);
    });
    expect(await screen.findByText(/Kumi 已經更新了/)).toBeInTheDocument();
  });

  it('「版本與升級」頁自己會說升級完成，不重複顯示', () => {
    // Arrange
    renderNotice('/system');

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(screen.queryByText(/Kumi 已經更新了/)).not.toBeInTheDocument();
  });

  it('aria-modal 視窗開著時提示放進視窗裡、帶不受 inert 影響的標記，按鈕點得到；視窗關掉後回到 body', async () => {
    // Arrange
    const reloadSpy = vi.spyOn(reload, 'reloadPage').mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderNotice('/my-work', <ModalStub />);

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });
    const button = await screen.findByRole('button', { name: '重新整理' });
    const layer = button.closest('[aria-live]');

    // Assert（開著）
    expect(button.closest('[aria-modal="true"]')).not.toBeNull();
    expect(layer).toHaveAttribute('data-inert-exempt');
    expect(button.closest('[inert]')).toBeNull();
    expect(screen.getByText('頁面').closest('[inert]')).not.toBeNull();
    await user.click(button);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Act（關掉視窗）
    await user.click(screen.getByRole('button', { name: '關掉視窗' }));

    // Assert（關掉）
    const after = await screen.findByRole('button', { name: '重新整理' });
    expect(after.closest('[aria-modal="true"]')).toBeNull();
    expect(after.closest('[aria-live]')?.parentElement).toBe(document.body);
  });

  it('對話框開著時按「稍後」，焦點回到對話框，不掉回頁面本體', async () => {
    // Arrange
    const user = userEvent.setup();
    renderNotice('/my-work', <ModalStub />);
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    await user.click(await screen.findByRole('button', { name: '稍後' }));

    // Assert
    expect(screen.queryByRole('button', { name: '稍後' })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
  });

  it('沒有對話框時按「稍後」，焦點放到頁面的主要內容', async () => {
    // Arrange
    const user = userEvent.setup();
    renderNotice(
      '/my-work',
      <main id="main-content" tabIndex={-1}>
        主要內容
      </main>,
    );
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    await user.click(await screen.findByRole('button', { name: '稍後' }));

    // Assert
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
});
