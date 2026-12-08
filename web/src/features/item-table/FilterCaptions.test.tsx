import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BELOW_WIDE_QUERY, COMPACT_QUERY } from '../../lib/useMediaQuery';
import { signedInAs } from '../../test/api';
import { agyDetail, agyItem, exampleOwner, smkDetail } from '../../test/fixtures';
import { serveItems } from '../../test/items';
import { renderApp } from '../../test/renderApp';

function stubScreen(matching: readonly string[]) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.includes(query),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** 下拉的名稱來自 aria-labelledby 指到的 label：篩選列上它就是畫在下拉上方的那一行小字。 */
function labelOf(control: HTMLElement): HTMLElement | null {
  const id = control.getAttribute('aria-labelledby');
  return id === null ? null : document.getElementById(id);
}

function expectCaption(control: HTMLElement, name: string) {
  const label = labelOf(control);
  expect(label).toHaveTextContent(name);
  expect(label).not.toHaveClass('visually-hidden');
  expect(label?.closest('[data-label-caption]')).not.toBeNull();
}

async function openProjectTable() {
  signedInAs(exampleOwner, { details: [agyDetail()] });
  serveItems('AGY', [agyItem({ number: 1, title: '官網需求' })]);
  const view = renderApp('/projects/AGY');
  await screen.findByRole('heading', { level: 1 });
  return view;
}

describe('篩選列上條件的名稱', () => {
  it('寬螢幕的專案表格：負責人與建立者的名稱以小字顯示在下拉上方，兩個「所有人」分得出來', async () => {
    // Arrange / Act
    await openProjectTable();

    // Assert
    const bar = await screen.findByRole('group', { name: '篩選項目' });
    for (const name of ['狀態', '負責人', '建立者', '到期', '優先度']) {
      expectCaption(within(bar).getByRole('combobox', { name }), name);
    }
  });

  it('搜尋框沒有小字的名稱：放大鏡與提示文字已經說明是搜尋', async () => {
    // Arrange / Act
    await openProjectTable();

    // Assert
    const bar = await screen.findByRole('group', { name: '篩選項目' });
    const search = within(bar).getByRole('searchbox', { name: '搜尋' });
    expect(search.closest('[data-label-caption]')).toBeNull();
    expect(within(bar).getByText('搜尋', { selector: 'label' })).toHaveClass('visually-hidden');
  });

  it('我的工作的篩選列也一樣：到期、優先度的名稱在下拉上方', async () => {
    // Arrange
    signedInAs(exampleOwner, { details: [smkDetail()], myWork: [] });

    // Act
    renderApp('/my-work');

    // Assert
    const bar = await screen.findByRole('group', { name: '篩選項目' });
    expectCaption(await within(bar).findByRole('combobox', { name: '到期' }), '到期');
    expectCaption(within(bar).getByRole('combobox', { name: '優先度' }), '優先度');
  });

  it('「更多條件」浮層裡是一般的欄位標籤（浮層裡上方沒有留空間）', async () => {
    // Arrange
    signedInAs(exampleOwner, { details: [smkDetail()], myWork: [] });
    const { user } = renderApp('/my-work');
    const bar = await screen.findByRole('group', { name: '篩選項目' });

    // Act
    await user.click(await within(bar).findByRole('button', { name: '更多條件' }));

    // Assert
    const more = await screen.findByRole('group', { name: '更多條件' });
    const project = within(more).getByRole('combobox', { name: '專案' });
    expect(labelOf(project)).not.toHaveClass('visually-hidden');
    expect(project.closest('[data-label-caption]')).toBeNull();
  });

  it('手機的「篩選」浮層裡是一般的欄位標籤，不是小字', async () => {
    // Arrange
    stubScreen([COMPACT_QUERY, BELOW_WIDE_QUERY]);
    const { user } = await openProjectTable();

    // Act
    await user.click(await screen.findByRole('button', { name: '篩選' }));

    // Assert
    const group = await screen.findByRole('group', { name: '篩選項目' });
    const assignee = within(group).getByRole('combobox', { name: '負責人' });
    expect(labelOf(assignee)).not.toHaveClass('visually-hidden');
    expect(assignee.closest('[data-label-caption]')).toBeNull();
  });
});
