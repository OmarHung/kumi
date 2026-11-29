import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../../test/api';
import { exampleMember } from '../../../test/fixtures';
import { currentPath, renderApp } from '../../../test/renderApp';

async function openChapter() {
  signedInAs(exampleMember);
  const view = renderApp('/learn/breakdown');
  await screen.findByRole('heading', { level: 1, name: '拆工作與排優先' });
  return view;
}

describe('學習中心：拆工作與排優先', () => {
  it('各節的標題照順序排，最後是延伸閱讀', async () => {
    // Arrange / Act
    await openChapter();

    // Assert
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual([
      '1. 由大到小拆',
      '2. 使用者故事（User Story）與驗收條件（Acceptance Criteria）',
      '3. 一件事只有一個負責人（Owner）',
      '4. 拆得好不好：INVEST',
      '5. 估計（Estimation）：大小，不是工時',
      '6. 排優先（Prioritization）',
      '7. 開始日與到期日',
      '8. 在 Kumi 裡動手做',
      '9. 常見的錯誤',
      '延伸閱讀',
    ]);
  });

  it('別章連過來的四個錨點都在', async () => {
    // Arrange / Act
    await openChapter();

    // Assert
    for (const id of ['levels', 'owner', 'estimate', 'priority']) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });

  it('有「在 Kumi 裡」的提示，延伸閱讀有七筆', async () => {
    // Arrange / Act
    await openChapter();

    // Assert
    expect(screen.getAllByRole('note', { name: '在 Kumi 裡' }).length).toBeGreaterThan(0);
    expect(within(screen.getByRole('list', { name: '延伸閱讀' })).getAllByRole('listitem')).toHaveLength(7);
  });

  it('結尾的連結回到「怎麼選一種方式」', async () => {
    // Arrange
    const user = userEvent.setup();
    const { router } = await openChapter();

    // Act
    await user.click(within(screen.getByRole('article', { name: '拆工作與排優先' })).getByRole('link', { name: '怎麼選一種方式' }));

    // Assert
    expect(currentPath(router)).toBe('/learn/choosing');
  });
});
