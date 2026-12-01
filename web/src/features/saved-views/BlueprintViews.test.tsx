import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ViewDefinition } from '../../api/blueprint';
import type { ProjectDetail, SavedView } from '../../api/types';
import { signedInAs } from '../../test/api';
import { serveItemsByQuery } from '../../test/board';
import { agyDetail, agyItem, agyProject, exampleOwner } from '../../test/fixtures';
import { currentPath, renderApp } from '../../test/renderApp';
import { savedViewOf, serveSavedViews } from '../../test/savedViews';

const BLUEPRINT_VIEWS: readonly ViewDefinition[] = [
  { key: 'progress_board', name: '進度看板', type: 'board', groupBy: 'state' },
  { key: 'by_due', name: '依到期日', type: 'table', columns: ['title', 'state', 'due_date'], sort: [{ field: 'due_date', direction: 'asc' }] },
  { key: 'client_view', name: '給客戶看', type: 'table', filter: { itemTypes: ['task'] }, visibleTo: ['client'] },
];

function detailWithViews(overrides: Partial<ProjectDetail> = {}): ProjectDetail {
  const detail = agyDetail(overrides);
  return { ...detail, blueprint: { ...detail.blueprint, views: BLUEPRINT_VIEWS } };
}

async function openAgy(path: string, detail: ProjectDetail, views: readonly SavedView[] = []) {
  signedInAs(exampleOwner, { details: [detail] });
  serveItemsByQuery('AGY', [agyItem({ number: 1, title: '官網需求' })]);
  serveSavedViews('AGY', [...views]);
  const app = renderApp(path);
  await screen.findByRole('table', { name: '項目' });
  return app;
}

async function openMenu(app: Awaited<ReturnType<typeof openAgy>>) {
  await app.user.click(await screen.findByRole('button', { name: /^檢視/ }));
  return screen.findByRole('menu', { name: '檢視' });
}

function labels(menu: HTMLElement): string[] {
  return Array.from(menu.querySelectorAll('[role^="menuitem"]')).map((item) => item.textContent);
}

describe('檢視選單：專案的檢視（藍圖裡寫的）', () => {
  it('列在自己的檢視前面，兩組各有名字；不在 visibleTo 名單上的角色看不到那一個', async () => {
    // Arrange
    const app = await openAgy('/projects/AGY?q=官網', detailWithViews(), [savedViewOf('本週要交', { due: 'week' })]);

    // Act
    const menu = await openMenu(app);

    // Assert
    expect(labels(menu)).toEqual(['進度看板', '依到期日', '本週要交', '另存成檢視…']);
    expect(within(menu).getByText('專案的檢視')).toBeInTheDocument();
    expect(within(menu).getByText('我的檢視')).toBeInTheDocument();
  });

  it('名單上的角色看得到 visibleTo 的檢視', async () => {
    // Arrange
    const app = await openAgy('/projects/AGY?q=官網', detailWithViews({ project: { ...agyProject, myRole: 'client' } }));

    // Act
    const menu = await openMenu(app);

    // Assert
    expect(labels(menu)).toEqual(['進度看板', '依到期日', '給客戶看', '另存成檢視…']);
  });

  it('點了套用：條件導到網址，按鈕說出目前是哪一個，選單裡打勾，沒有重新命名與刪除', async () => {
    // Arrange
    const app = await openAgy('/projects/AGY?q=官網', detailWithViews());
    const menu = await openMenu(app);

    // Act
    await app.user.click(within(menu).getByRole('menuitemradio', { name: /依到期日/ }));

    // Assert
    expect(currentPath(app.router)).toBe(`/projects/AGY?${new URLSearchParams('sort=due_date:asc').toString()}`);
    const reopened = await openMenu(app);
    expect(screen.getByRole('button', { name: '檢視，目前是「依到期日」' })).toBeInTheDocument();
    expect(within(reopened).getByRole('menuitemradio', { name: /依到期日/ })).toHaveAttribute('aria-checked', 'true');
    expect(labels(reopened)).toEqual(['進度看板', '依到期日', '另存成檢視…']);
  });

  it('檢視寫了欄位：套用之後表格只顯示那幾欄（編號與標題一定在），「顯示的欄位」照樣可以自己調', async () => {
    // Arrange
    const app = await openAgy('/projects/AGY', detailWithViews());
    const table = screen.getByRole('table', { name: '項目' });
    const headers = () => within(table).getAllByRole('columnheader').map((header) => header.textContent.trim()).filter((name) => name !== '' && name !== '選取');
    const before = headers();
    const menu = await openMenu(app);

    // Act
    await app.user.click(within(menu).getByRole('menuitemradio', { name: /依到期日/ }));

    // Assert
    expect(before).toContain('負責人');
    await waitFor(() => {
      expect(headers().map((name) => name.replace(/[，,].*$/, ''))).toEqual(['編號', '標題', '狀態', '到期日']);
    });
    expect(screen.getByRole('button', { name: /顯示的欄位/ })).toBeInTheDocument();
  });

  it('套用看板的檢視會換到看板', async () => {
    // Arrange
    const app = await openAgy('/projects/AGY', detailWithViews());
    const menu = await openMenu(app);

    // Act
    await app.user.click(within(menu).getByRole('menuitemradio', { name: /進度看板/ }));

    // Assert
    await waitFor(() => {
      expect(currentPath(app.router)).toBe('/projects/AGY?view=board');
    });
  });

  it('自己的檢視和專案的檢視條件一樣時算自己的：打勾的是自己的，可以重新命名與刪除', async () => {
    // Arrange
    const own = savedViewOf('我的排法', { sort: 'due_date:asc' });
    const app = await openAgy('/projects/AGY?sort=due_date:asc', detailWithViews(), [own]);

    // Act
    const menu = await openMenu(app);

    // Assert
    expect(within(menu).getByRole('menuitemradio', { name: /我的排法/ })).toHaveAttribute('aria-checked', 'true');
    expect(within(menu).getByRole('menuitemradio', { name: /依到期日/ })).toHaveAttribute('aria-checked', 'false');
    expect(labels(menu)).toEqual(['進度看板', '依到期日', '我的排法', '另存成檢視…', '重新命名…', '刪除「我的排法」']);
  });
});
