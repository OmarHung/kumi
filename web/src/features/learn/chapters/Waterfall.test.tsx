import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../../test/api';
import { exampleMember } from '../../../test/fixtures';
import { currentPath, renderApp } from '../../../test/renderApp';

async function openChapter() {
  signedInAs(exampleMember);
  const view = renderApp('/learn/waterfall');
  const article = await screen.findByRole('article', { name: '階段式（瀑布）' });
  return { ...view, article };
}

describe('學習中心：階段式（瀑布）', () => {
  it('各節的標題照順序，最後一節是延伸閱讀', async () => {
    // Arrange / Act
    const { article } = await openChapter();

    // Assert
    expect(within(article).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '1. 一段做完才往下',
      '2. 六個階段',
      '3. 關卡：往下走之前誰來確認',
      '4. 里程碑：有到期日的目標',
      '5. 拆工作與排時程（Schedule）',
      '6. 範圍變了怎麼辦',
      '7. 在 Kumi 裡動手做',
      '8. 常見的錯誤',
      '延伸閱讀',
    ]);
  });

  it('別章會連過來的錨點都在，而且至少有一則「在 Kumi 裡」', async () => {
    // Arrange / Act
    const { article } = await openChapter();

    // Assert
    for (const id of ['phases', 'gates', 'milestones', 'references']) {
      expect(article.querySelector(`#${id}`)).not.toBeNull();
    }
    expect(within(article).getAllByRole('note', { name: '在 Kumi 裡' }).length).toBeGreaterThan(0);
  });

  it('延伸閱讀列出七筆', async () => {
    // Arrange / Act
    const { article } = await openChapter();

    // Assert
    const list = within(article).getByRole('list', { name: '延伸閱讀' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
  });

  it('點「拆工作與排優先」的連結會到那一章，並帶層級一節的錨點', async () => {
    // Arrange
    const user = userEvent.setup();
    const { article, router } = await openChapter();

    const link = within(article).getAllByRole('link', { name: /拆工作與排優先/ })[0] as HTMLElement;

    // Act
    await user.click(link);

    // Assert
    expect(link).toHaveAttribute('href', '/learn/breakdown#levels');
    expect(currentPath(router)).toBe('/learn/breakdown');
  });
});
