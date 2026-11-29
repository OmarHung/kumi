import { createBook, type BookChapter } from '../help/book';

export const LEARN_PATH = '/learn';
export const LEARN_LABEL = '學習中心';

export type LearnChapterKey = 'choosing' | 'breakdown' | 'kanban' | 'scrum' | 'waterfall' | 'hybrid';

export type LearnChapter = BookChapter<LearnChapterKey>;

function chapter(key: LearnChapterKey, label: string): LearnChapter {
  return { key, label, path: `${LEARN_PATH}/${key}` };
}

/**
 * 學習中心的章節，由淺入深：先「入門」（怎麼選、每種方式都用得到的基本功），再「方法」（從最簡單的看板到混合式）。
 * 第一組的第一章是 /learn 打開時看到的。
 */
export const LEARN_BOOK = createBook<LearnChapterKey>(LEARN_PATH, LEARN_LABEL, [
  { key: 'basics', label: '入門', items: [chapter('choosing', '怎麼選一種方式'), chapter('breakdown', '拆工作與排優先')] },
  {
    key: 'methods',
    label: '方法',
    items: [chapter('kanban', '看板（Kanban）'), chapter('scrum', 'Scrum'), chapter('waterfall', '階段式（瀑布）'), chapter('hybrid', '混合式')],
  },
]);

/** 站內連到某一章（某一節）的網址，章與章之間互相引用時用，不手寫網址。 */
export function learnChapterPath(key: LearnChapterKey, sectionId?: string): string {
  const path = `${LEARN_PATH}/${key}`;
  return sectionId === undefined ? path : `${path}#${sectionId}`;
}
