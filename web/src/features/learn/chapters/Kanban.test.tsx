import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../../test/api';
import { exampleMember } from '../../../test/fixtures';
import { currentPath, renderApp } from '../../../test/renderApp';

async function openKanban() {
  signedInAs(exampleMember);
  const view = renderApp('/learn/kanban');
  const article = await screen.findByRole('article', { name: '看板（Kanban）' });
  return { ...view, article };
}

describe('學習中心：看板章', () => {
  it('節的標題照順序排，延伸閱讀在最後', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    expect(within(article).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '1. 看板（Kanban Board）長什麼樣',
      '2. 拉式（Pull System）：做完一件，再拉下一件',
      '3. 限制同時進行的工作（Work in Progress，WIP）',
      '4. 流動（Flow）與週期時間（Cycle Time）',
      '5. 什麼時候適合看板',
      '6. Kumi 的看板模板',
      '7. 在 Kumi 裡動手做',
      '8. 常見的錯誤',
      '延伸閱讀',
    ]);
  });

  it('別章連過來的錨點都在', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    for (const id of ['board', 'wip', 'flow', 'references']) {
      expect(article.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it('有「在 Kumi 裡」的提示，並說明 Kumi 沒有 WIP 上限的功能', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    const tips = within(article).getAllByRole('note', { name: '在 Kumi 裡' });
    expect(tips.length).toBeGreaterThanOrEqual(2);
    expect(article).toHaveTextContent('Kumi 沒有 WIP 上限的功能');
  });

  it('延伸閱讀有五筆，影片標出長度', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    const list = within(article).getByRole('list', { name: '延伸閱讀' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(list).toHaveTextContent('約 6 分鐘');
  });

  it('點「Scrum」連到 Scrum 章', async () => {
    // Arrange
    const { article, router, user } = await openKanban();

    // Act
    await user.click(within(article).getByRole('link', { name: 'Scrum' }));

    // Assert
    expect(currentPath(router)).toBe('/learn/scrum');
  });

  it('怎麼選一種方式的連結帶著 compare 錨點', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    expect(within(article).getByRole('link', { name: '怎麼選一種方式的比較表' })).toHaveAttribute('href', '/learn/choosing#compare');
  });

  it('拉式一節說明欄裡不能手動排序，用優先度找最急的', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    expect(article).toHaveTextContent('欄裡照編號排，不能手動排順序');
    expect(article).toHaveTextContent('優先度');
  });

  it('被流程擋下拖曳時列出三種情況', async () => {
    // Arrange / Act
    const { article } = await openKanban();

    // Assert
    const list = within(article).getByRole('list', { name: '拖不動的時候' });
    expect(within(list).getAllByRole('listitem').slice(0, 3).map((item) => item.textContent)).toEqual([
      expect.stringContaining('流程沒有這條路'),
      expect.stringContaining('限定角色'),
      expect.stringContaining('要先填欄位'),
    ]);
  });
});
