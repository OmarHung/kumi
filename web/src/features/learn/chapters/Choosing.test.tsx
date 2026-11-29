import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../../test/api';
import { exampleMember } from '../../../test/fixtures';
import { currentPath, renderApp } from '../../../test/renderApp';

async function openChapter() {
  signedInAs(exampleMember);
  const view = renderApp('/learn/choosing');
  await screen.findByRole('heading', { level: 1, name: '怎麼選一種方式' });
  return view;
}

describe('學習中心：怎麼選一種方式', () => {
  it('各節的標題照順序排，最後是延伸閱讀', async () => {
    // Arrange / Act
    await openChapter();

    // Assert
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([
      '1. 專案管理（Project Management）在管什麼',
      '2. 敏捷（Agile）的精神與瀑布（Waterfall）',
      '3. 四種常見的方式',
      '4. 並排比較',
      '5. 用三個問題判斷',
      '6. 你的工作像什麼，就用哪個模板',
      '7. 在 Kumi 裡動手做',
      '8. 常見的錯誤',
      '延伸閱讀',
    ]);
  });

  it('別章連過來的錨點都在，比較表有四種方式', async () => {
    // Arrange / Act
    await openChapter();

    // Assert
    expect(document.getElementById('compare')).not.toBeNull();
    expect(document.getElementById('questions')).not.toBeNull();
    const table = screen.getByRole('table', { name: '四種方式的比較' });
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['比較項目', '看板', 'Scrum', '階段式', '混合式']);
  });

  it('有「在 Kumi 裡」的提示，延伸閱讀有五筆', async () => {
    // Arrange / Act
    await openChapter();

    // Assert
    expect(screen.getAllByRole('note', { name: '在 Kumi 裡' }).length).toBeGreaterThan(0);
    expect(within(screen.getByRole('list', { name: '延伸閱讀' })).getAllByRole('listitem')).toHaveLength(5);
  });

  it('點「看板」的格子到看板那一章', async () => {
    // Arrange
    const user = userEvent.setup();
    const { router } = await openChapter();

    // Act
    await user.click(within(screen.getByRole('list', { name: '四種常見的方式，點了看那一章' })).getByRole('link', { name: /看板/ }));

    // Assert
    expect(currentPath(router)).toBe('/learn/kanban');
  });
});
