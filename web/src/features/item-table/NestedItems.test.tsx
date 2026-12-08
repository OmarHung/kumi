import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Item } from '../../api/types';
import { created, serveActivity } from '../../test/activity';
import { signedInAs } from '../../test/api';
import { agyDetail, agyItem, exampleOwner, smkDetail, smkItem } from '../../test/fixtures';
import { detailOf, serveItem, serveItems } from '../../test/items';
import { renderApp } from '../../test/renderApp';

const NESTING_OPTION = '下層項目收在上層項目底下';

const ITEMS: readonly Item[] = [
  agyItem({ number: 1, title: '官網需求' }),
  agyItem({ number: 2, type: 'task', title: '版面設計', state: 'todo', parentKey: 'AGY-1' }),
  agyItem({ number: 3, type: 'task', title: '切版', state: 'todo', parentKey: 'AGY-1' }),
  agyItem({ number: 4, title: '另一個需求' }),
];

async function openTable(path = '/projects/AGY', items: readonly Item[] = ITEMS) {
  signedInAs(exampleOwner, { details: [agyDetail()] });
  serveItems('AGY', items);
  const view = renderApp(path);
  const table = await screen.findByRole('table', { name: '項目' });
  return { ...view, table };
}

/** 表身每一列的編號，照畫面的順序。 */
function rowKeys(table: HTMLElement): string[] {
  return Array.from(table.querySelectorAll('tbody tr')).map((row) => row.getAttribute('data-row-key') ?? '');
}

function rowOf(table: HTMLElement, key: string): HTMLElement {
  const row = table.querySelector<HTMLElement>(`tbody tr[data-row-key="${key}"]`);
  if (row === null) throw new Error(`找不到 ${key} 那一列`);
  return row;
}

function rememberNested(projectKey: string) {
  localStorage.setItem(`item-table.nesting.${projectKey}`, 'true');
}

describe('表格：下層項目收在上層項目底下', () => {
  it('預設照原本的樣子：每個項目各一列，沒有展開的按鈕', async () => {
    // Act
    const { table } = await openTable();

    // Assert
    expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-2', 'AGY-3', 'AGY-4']);
    expect(within(table).queryByRole('button', { name: /下層項目/ })).not.toBeInTheDocument();
  });

  it('在「顯示的欄位」打開之後，下層收在上層底下；按上層的按鈕展開，再按一次收起來', async () => {
    // Arrange
    const { user, table } = await openTable();

    // Act：打開
    await user.click(screen.getByRole('button', { name: '顯示的欄位' }));
    await user.click(screen.getByRole('checkbox', { name: NESTING_OPTION }));

    // Assert：收起來
    await waitFor(() => {
      expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-4']);
    });
    const toggle = within(rowOf(table, 'AGY-1')).getByRole('button', { name: '2 個下層項目' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(rowOf(table, 'AGY-4')).queryByRole('button', { name: /下層項目/ })).not.toBeInTheDocument();

    // Act：展開
    await user.click(toggle);

    // Assert
    expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-2', 'AGY-3', 'AGY-4']);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(rowOf(table, 'AGY-2')).toHaveAttribute('data-depth', '1');
    expect(rowOf(table, 'AGY-1')).toHaveAttribute('data-depth', '0');

    // Act：收起來
    await user.click(toggle);

    // Assert
    expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-4']);
  });

  it('選擇記在這個瀏覽器（每個專案一份），取消勾選回到一個項目一列', async () => {
    // Arrange
    rememberNested('AGY');
    const { user, table } = await openTable();
    expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-4']);

    // Act
    await user.click(screen.getByRole('button', { name: '顯示的欄位' }));
    const option = screen.getByRole('checkbox', { name: NESTING_OPTION });
    expect(option).toBeChecked();
    await user.click(option);

    // Assert
    await waitFor(() => {
      expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-2', 'AGY-3', 'AGY-4']);
    });
    expect(localStorage.getItem('item-table.nesting.AGY')).toBe('false');
  });

  it('上層被篩掉（不在清單裡）的下層照樣列出來，留在自己的位置', async () => {
    // Arrange
    rememberNested('AGY');

    // Act
    const { table } = await openTable('/projects/AGY', [ITEMS[1] as Item, ITEMS[3] as Item]);

    // Assert
    expect(rowKeys(table)).toEqual(['AGY-2', 'AGY-4']);
  });

  it('專案的類型都沒有上層時，「顯示的欄位」裡沒有這個選項', async () => {
    // Arrange
    signedInAs(exampleOwner, { details: [smkDetail()] });
    serveItems('SMK', [smkItem({ number: 1 })]);
    const { user } = renderApp('/projects/SMK');
    await screen.findByRole('table', { name: '項目' });

    // Act
    await user.click(screen.getByRole('button', { name: '顯示的欄位' }));

    // Assert
    expect(screen.queryByRole('checkbox', { name: NESTING_OPTION })).not.toBeInTheDocument();
  });

  it('「選取全部」只選看得到的列：收起來的下層不會被一起選走', async () => {
    // Arrange
    rememberNested('AGY');
    const { user, table } = await openTable();

    // Act
    await user.click(within(table).getByRole('checkbox', { name: '選取全部已載入的項目' }));

    // Assert
    const bar = await screen.findByRole('toolbar', { name: '批次操作' });
    expect(bar).toHaveTextContent('已選 2 個');
  });

  it('收起上層時，選了的下層從選取裡拿掉', async () => {
    // Arrange
    rememberNested('AGY');
    const { user, table } = await openTable();
    const toggle = within(rowOf(table, 'AGY-1')).getByRole('button', { name: '2 個下層項目' });
    await user.click(toggle);
    await user.click(within(table).getByRole('checkbox', { name: '選取 AGY-2' }));
    await user.click(within(table).getByRole('checkbox', { name: '選取 AGY-4' }));
    expect(await screen.findByRole('toolbar', { name: '批次操作' })).toHaveTextContent('已選 2 個');

    // Act
    await user.click(toggle);

    // Assert
    await waitFor(() => {
      expect(screen.getByRole('toolbar', { name: '批次操作' })).toHaveTextContent('已選 1 個');
    });
  });

  it('旁邊的面板開著收起來的下層時，展開它的上層，表格上看得到開著的那一列', async () => {
    // Arrange
    rememberNested('AGY');
    serveItem(detailOf(ITEMS[2] as Item));
    serveActivity('AGY-3', [created()]);

    // Act
    const { table } = await openTable('/projects/AGY?item=AGY-3');

    // Assert
    await waitFor(() => {
      expect(rowKeys(table)).toEqual(['AGY-1', 'AGY-2', 'AGY-3', 'AGY-4']);
    });
    expect(within(rowOf(table, 'AGY-1')).getByRole('button', { name: '2 個下層項目' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('展開的按鈕在標題的連結後面：從標題按右鍵走到它，Enter 展開，F2 不會按它', async () => {
    // Arrange
    rememberNested('AGY');
    const { user, table } = await openTable();
    const link = within(rowOf(table, 'AGY-1')).getByRole('link', { name: '官網需求' });
    const toggle = within(rowOf(table, 'AGY-1')).getByRole('button', { name: '2 個下層項目' });
    link.focus();

    // Act
    await user.keyboard('{ArrowRight}');

    // Assert
    expect(toggle).toHaveFocus();
    await user.keyboard('{F2}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveFocus();
  });

  it('展開之後焦點在按鈕上，方向鍵照樣在格子之間移動（aria-expanded 不是開著的下拉）', async () => {
    // Arrange
    rememberNested('AGY');
    const { user, table } = await openTable();
    const toggle = within(rowOf(table, 'AGY-1')).getByRole('button', { name: '2 個下層項目' });
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Act
    await user.keyboard('{ArrowDown}');

    // Assert：下一列（第一個下層）只有標題的連結
    expect(within(rowOf(table, 'AGY-2')).getByRole('link', { name: '版面設計' })).toHaveFocus();

    // Act：回到上一列（停在標題），往右到展開了的按鈕，再往左
    await user.keyboard('{ArrowUp}{ArrowRight}');
    expect(toggle).toHaveFocus();
    await user.keyboard('{ArrowLeft}');

    // Assert
    expect(within(rowOf(table, 'AGY-1')).getByRole('link', { name: '官網需求' })).toHaveFocus();
  });
});
