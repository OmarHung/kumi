import type { SubNavGroup } from '../../components/SubNav/SubNav';
import { createBook, type BookChapter } from './book';

export const HELP_PATH = '/help';
export const HELP_LABEL = '使用說明';

export type HelpChapterKey = 'quick-start';

export type HelpChapter = BookChapter<HelpChapterKey>;

/** 使用說明的每一章，依組、照這個順序排在次導覽；第一組的第一章是 /help 打開時看到的。 */
export const HELP_BOOK = createBook<HelpChapterKey>(HELP_PATH, HELP_LABEL, [
  {
    key: 'start',
    label: '開始使用',
    items: [{ key: 'quick-start', label: '快速上手', path: `${HELP_PATH}/quick-start` }],
  },
]);

export const HELP_CHAPTERS: readonly HelpChapter[] = HELP_BOOK.chapters;

/** 網址的那一段對到哪一章；沒有那一段是第一章，不認得的是 undefined（找不到的頁）。 */
export function findHelpChapter(segment: string | undefined): HelpChapter | undefined {
  return HELP_BOOK.find(segment);
}

export function helpNavGroups(): readonly SubNavGroup[] {
  return HELP_BOOK.groups;
}
