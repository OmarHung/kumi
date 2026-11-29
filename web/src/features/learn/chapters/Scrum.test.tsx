import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../../test/api';
import { exampleMember } from '../../../test/fixtures';
import { currentPath, renderApp } from '../../../test/renderApp';

async function openScrum() {
  signedInAs(exampleMember);
  const view = renderApp('/learn/scrum');
  const article = await screen.findByRole('article', { name: 'Scrum' });
  return { ...view, article };
}

describe('學習中心：Scrum 章', () => {
  it('節的標題照順序排，延伸閱讀在最後', async () => {
    // Arrange / Act
    const { article } = await openScrum();

    // Assert
    expect(within(article).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '1. 衝刺（Sprint）：固定長度的一段時間',
      '2. 三個角色',
      '3. 一個衝刺的節奏',
      '4. 兩份待辦清單（Backlog）',
      '5. 完成的定義（Definition of Done，DoD）',
      '6. 故事點數與團隊速度（Velocity）',
      '7. 在 Kumi 裡動手做',
      '8. 常見的錯誤',
      '延伸閱讀',
    ]);
  });

  it('別章連過來的錨點都在', async () => {
    // Arrange / Act
    const { article } = await openScrum();

    // Assert
    for (const id of ['sprint', 'roles', 'events', 'definition-of-done', 'story-points', 'references']) {
      expect(article.querySelector(`#${id}`), id).not.toBeNull();
    }
  });

  it('流程五個狀態照順序畫出來，並說明哪些任務可以略過測試', async () => {
    // Arrange / Act
    const { article } = await openScrum();

    // Assert
    const flow = within(article).getByRole('list', { name: 'Scrum 衝刺模板的流程' });
    expect(within(flow).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('待辦'),
      expect.stringContaining('進行中'),
      expect.stringContaining('審查中'),
      expect.stringContaining('測試中'),
      expect.stringContaining('完成'),
    ]);
    expect(article).toHaveTextContent('審查過了可以直接完成');
  });

  it('有「在 Kumi 裡」的提示，並說明 Kumi 沒有燃盡圖與速度圖', async () => {
    // Arrange / Act
    const { article } = await openScrum();

    // Assert
    expect(within(article).getAllByRole('note', { name: '在 Kumi 裡' }).length).toBeGreaterThanOrEqual(3);
    expect(article).toHaveTextContent('Kumi 沒有燃盡圖（Burndown Chart）與速度圖');
  });

  it('延伸閱讀有六筆，影片標出長度', async () => {
    // Arrange / Act
    const { article } = await openScrum();

    // Assert
    const list = within(article).getByRole('list', { name: '延伸閱讀' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(6);
    expect(list).toHaveTextContent('約 2 分鐘');
  });

  it('點「拆工作與排優先」連到拆工作那一章的估計一節', async () => {
    // Arrange
    const { article, router, user } = await openScrum();

    // Act
    await user.click(within(article).getByRole('link', { name: '拆工作與排優先' }));

    // Assert
    expect(currentPath(router)).toBe('/learn/breakdown');
    expect(router.state.location.hash).toBe('#estimate');
  });
});
