import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { exampleMember } from '../../test/fixtures';
import { currentPath, renderApp } from '../../test/renderApp';
import { LEARN_BOOK, learnChapterPath } from './learnChapters';

afterEach(() => {
  // jsdom 本來沒有 scrollIntoView：測試放的假的要拿掉，不留到別的測試。
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

async function openLearn(path: string, heading: string) {
  signedInAs(exampleMember);
  const view = renderApp(path);
  await screen.findByRole('heading', { level: 1, name: heading });
  return view;
}

describe('學習中心：章節', () => {
  it('/learn 打開第一章（怎麼選一種方式），位置是「學習中心」，分頁標題帶上章名', async () => {
    // Arrange / Act
    await openLearn('/learn', '怎麼選一種方式');

    // Assert
    const crumbs = screen.getByRole('navigation', { name: '位置' });
    expect(within(crumbs).getByText('學習中心')).toBeInTheDocument();
    expect(document.title).toContain('怎麼選一種方式 · 學習中心');
  });

  it('次導覽由淺入深分兩組：入門兩章、方法四章，目前這一章標 aria-current', async () => {
    // Arrange / Act
    await openLearn('/learn/scrum', 'Scrum');

    // Assert
    const nav = screen.getByRole('navigation', { name: '學習中心' });
    expect(within(nav).getByText('入門')).toBeInTheDocument();
    expect(within(nav).getByText('方法')).toBeInTheDocument();
    expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
      '怎麼選一種方式',
      '拆工作與排優先',
      '看板（Kanban）',
      'Scrum',
      '階段式（瀑布）',
      '混合式',
    ]);
    expect(within(nav).getByRole('link', { name: 'Scrum' })).toHaveAttribute('aria-current', 'page');
  });

  it('不認得的章節是找不到的頁，可以回到學習中心', async () => {
    // Arrange
    signedInAs(exampleMember);

    // Act
    renderApp('/learn/no-such-chapter');

    // Assert
    expect(await screen.findByRole('heading', { level: 1, name: '找不到這一章' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '回到學習中心' })).toHaveAttribute('href', '/learn');
  });

  it('側欄的「學習中心」在「使用說明」上面，點了打開第一章', async () => {
    // Arrange
    const user = userEvent.setup();
    const { router } = await openLearn('/learn/kanban', '看板（Kanban）');
    const sidebarNav = screen.getByRole('navigation', { name: '主要導覽' });
    const labels = within(sidebarNav)
      .getAllByRole('link')
      .map((link) => link.textContent);

    // Act
    await user.click(within(sidebarNav).getByRole('link', { name: '學習中心' }));

    // Assert
    expect(labels.indexOf('學習中心')).toBe(labels.indexOf('使用說明') - 1);
    expect(currentPath(router)).toBe('/learn');
  });

  it('章與章之間的連結用 learnChapterPath 組，網址帶著錨點', () => {
    // Arrange / Act / Assert
    expect(learnChapterPath('scrum')).toBe('/learn/scrum');
    expect(learnChapterPath('kanban', 'wip')).toBe('/learn/kanban#wip');
  });
});

describe('學習中心：每一章的共同規則', () => {
  it.each(LEARN_BOOK.chapters.map((chapter) => [chapter.label, chapter.path] as const))(
    '「%s」：第一節標 data-content-start，外部連結一律 https、另開新分頁、不帶 opener',
    async (label, path) => {
      // Arrange / Act
      await openLearn(path, label);

      // Assert
      const article = screen.getByRole('article', { name: label });
      expect(article.querySelectorAll('[data-content-start]')).toHaveLength(1);
      const external = within(article)
        .queryAllByRole('link')
        .filter((link) => link.getAttribute('target') === '_blank');
      for (const link of external) {
        expect(link.getAttribute('href')).toMatch(/^https:\/\//);
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        expect(link).toHaveTextContent('（另開新分頁）');
      }
      const internal = within(article)
        .queryAllByRole('link')
        .filter((link) => link.getAttribute('target') !== '_blank');
      for (const link of internal) {
        expect(link.getAttribute('href')).toMatch(/^\//);
      }
    },
  );
});
