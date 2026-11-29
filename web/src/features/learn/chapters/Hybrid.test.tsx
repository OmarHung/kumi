import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../../test/api';
import { exampleMember } from '../../../test/fixtures';
import { currentPath, renderApp } from '../../../test/renderApp';

async function openChapter() {
  signedInAs(exampleMember);
  const view = renderApp('/learn/hybrid');
  const article = await screen.findByRole('article', { name: '混合式' });
  return { ...view, article };
}

describe('學習中心：混合式', () => {
  it('各節的標題照順序，最後一節是延伸閱讀', async () => {
    // Arrange / Act
    const { article } = await openChapter();

    // Assert
    expect(within(article).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      '1. 兩種做法各取一半',
      '2. 兩層：外層管承諾，內層管做事',
      '3. 接案團隊的做法',
      '4. 等客戶、等別人',
      '5. 陷阱與怎麼開始',
      '6. 在 Kumi 裡動手做',
      '7. 常見的錯誤',
      '延伸閱讀',
    ]);
  });

  it('別章會連過來的錨點都在，而且至少有一則「在 Kumi 裡」', async () => {
    // Arrange / Act
    const { article } = await openChapter();

    // Assert
    for (const id of ['layers', 'agency', 'waiting', 'references']) {
      expect(article.querySelector(`#${id}`)).not.toBeNull();
    }
    expect(within(article).getAllByRole('note', { name: '在 Kumi 裡' }).length).toBeGreaterThan(0);
  });

  it('延伸閱讀列出五筆', async () => {
    // Arrange / Act
    const { article } = await openChapter();

    // Assert
    const list = within(article).getByRole('list', { name: '延伸閱讀' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
  });

  it('點「階段式」的連結會到階段式那一章', async () => {
    // Arrange
    const user = userEvent.setup();
    const { article, router } = await openChapter();

    // Act
    await user.click(within(article).getAllByRole('link', { name: /階段式/ })[0] as HTMLElement);

    // Assert
    expect(currentPath(router)).toBe('/learn/waterfall');
  });
});
