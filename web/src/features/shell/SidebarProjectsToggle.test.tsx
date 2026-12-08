import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BELOW_WIDE_QUERY, COMPACT_QUERY } from '../../lib/useMediaQuery';
import { signedInAs } from '../../test/api';
import { appProject, exampleOwner, webProject } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { SIDEBAR_PROJECTS_STORAGE_KEY } from './sidebarPreference';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 只有給的那些媒體查詢符合，其他一律不符合。 */
function stubScreen(matching: readonly string[]) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.includes(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const WEB_LINK = /^WEB\s*官網改版$/;

describe('側欄：專案清單的收展', () => {
  it('寬螢幕的「專案」右邊有「專案清單」按鈕，預設展開，aria-controls 指到專案清單', async () => {
    // Arrange
    signedInAs(exampleOwner, { projects: [webProject, appProject] });

    // Act
    renderApp('/my-work');

    // Assert
    const nav = await screen.findByRole('navigation', { name: '主要導覽' });
    const toggle = within(nav).getByRole('button', { name: '專案清單' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAttribute('title', '收合專案清單');
    const list = document.getElementById(toggle.getAttribute('aria-controls') ?? '');
    expect(list).not.toBeNull();
    expect(await within(list as HTMLElement).findByRole('link', { name: WEB_LINK })).toBeInTheDocument();
  });

  it('按了專案清單收起來、記在 shell.sidebarProjects；再按一次回來並拿掉設定，焦點留在按鈕上', async () => {
    // Arrange
    signedInAs(exampleOwner, { projects: [webProject, appProject] });
    const { user } = renderApp('/my-work');
    const nav = await screen.findByRole('navigation', { name: '主要導覽' });
    await within(nav).findByRole('link', { name: WEB_LINK });
    const toggle = within(nav).getByRole('button', { name: '專案清單' });

    // Act
    await user.click(toggle);
    const linkAfterCollapse = within(nav).queryByRole('link', { name: WEB_LINK });
    const expandedAfterCollapse = toggle.getAttribute('aria-expanded');
    const titleAfterCollapse = toggle.getAttribute('title');
    const storedAfterCollapse = localStorage.getItem(SIDEBAR_PROJECTS_STORAGE_KEY);
    await user.click(toggle);

    // Assert
    expect(linkAfterCollapse).not.toBeInTheDocument();
    expect(expandedAfterCollapse).toBe('false');
    expect(titleAfterCollapse).toBe('展開專案清單');
    expect(storedAfterCollapse).toBe('collapsed');
    expect(within(nav).getByRole('link', { name: WEB_LINK })).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveFocus();
    expect(localStorage.getItem(SIDEBAR_PROJECTS_STORAGE_KEY)).toBeNull();
  });

  it('記著收合時一打開就收著，「專案」連結照樣在', async () => {
    // Arrange
    localStorage.setItem(SIDEBAR_PROJECTS_STORAGE_KEY, 'collapsed');
    signedInAs(exampleOwner, { projects: [webProject] });

    // Act
    renderApp('/my-work');

    // Assert
    const nav = await screen.findByRole('navigation', { name: '主要導覽' });
    expect(within(nav).getByRole('button', { name: '專案清單' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(nav).getByRole('link', { name: '專案' })).toHaveAttribute('href', '/projects');
    expect(within(nav).queryByRole('link', { name: WEB_LINK })).not.toBeInTheDocument();
  });

  it('圖示列打開的抽屜一律列出專案、沒有收展按鈕（就算記著收合）', async () => {
    // Arrange
    stubScreen([BELOW_WIDE_QUERY]);
    localStorage.setItem(SIDEBAR_PROJECTS_STORAGE_KEY, 'collapsed');
    signedInAs(exampleOwner, { projects: [webProject] });

    // Act
    renderApp('/my-work');

    // Assert
    const drawer = await screen.findByRole('navigation', { name: '更多導覽' });
    expect(await within(drawer).findByRole('link', { name: WEB_LINK })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: '專案清單' })).not.toBeInTheDocument();
  });

  it('窄螢幕的抽屜一律列出專案、沒有收展按鈕（就算記著收合）', async () => {
    // Arrange
    stubScreen([COMPACT_QUERY]);
    localStorage.setItem(SIDEBAR_PROJECTS_STORAGE_KEY, 'collapsed');
    signedInAs(exampleOwner, { projects: [webProject] });

    // Act
    renderApp('/my-work');

    // Assert
    const nav = await screen.findByRole('navigation', { name: '主要導覽' });
    expect(await within(nav).findByRole('link', { name: WEB_LINK })).toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: '專案清單' })).not.toBeInTheDocument();
  });
});
