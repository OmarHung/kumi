import { t } from '@lingui/core/macro';
import { createBook, type BookChapter } from '../help/book';

export const LEARN_PATH = '/learn';

export type LearnChapterKey = 'choosing' | 'breakdown' | 'kanban' | 'scrum' | 'waterfall' | 'hybrid';

export type LearnChapter = BookChapter<LearnChapterKey>;

// 標籤用 getter：檔案載入時還不知道語系，讀的時候才翻譯（createBook 與次導覽只傳遞物件，不會在載入時讀它）。
function chapter(key: LearnChapterKey, getLabel: () => string): LearnChapter {
  return {
    key,
    get label() {
      return getLabel();
    },
    path: `${LEARN_PATH}/${key}`,
  };
}

/**
 * 學習中心的章節，由淺入深：先「入門」（怎麼選、每種方式都用得到的基本功），再「方法」（從最簡單的看板到混合式）。
 * 第一組的第一章是 /learn 打開時看到的。
 */
const BASE_BOOK = createBook<LearnChapterKey>(LEARN_PATH, '', [
  {
    key: 'basics',
    get label() {
      return t`入門`;
    },
    items: [chapter('choosing', () => t`怎麼選一種方式`), chapter('breakdown', () => t`拆工作與排優先`)],
  },
  {
    key: 'methods',
    get label() {
      return t`方法`;
    },
    items: [
      chapter('kanban', () => t`看板（Kanban）`),
      chapter('scrum', () => 'Scrum'),
      chapter('waterfall', () => t`階段式（瀑布）`),
      chapter('hybrid', () => t`混合式`),
    ],
  },
]);

export const LEARN_BOOK: typeof BASE_BOOK = {
  ...BASE_BOOK,
  get label() {
    return t`學習中心`;
  },
};

/** 站內連到某一章（某一節）的網址，章與章之間互相引用時用，不手寫網址。 */
export function learnChapterPath(key: LearnChapterKey, sectionId?: string): string {
  const path = `${LEARN_PATH}/${key}`;
  return sectionId === undefined ? path : `${path}#${sectionId}`;
}
