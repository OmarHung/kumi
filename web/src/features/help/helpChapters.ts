import { t } from '@lingui/core/macro';
import { createBook, type BookChapter } from './book';

export const HELP_PATH = '/help';

/** 書名：檔案載入時還不知道語系，所以是函式，讀的時候才翻。 */
export function helpLabel(): string {
  return t`使用說明`;
}

export type HelpChapterKey = 'quick-start';

export type HelpChapter = BookChapter<HelpChapterKey>;

// 標籤用 getter：檔案載入時還不知道語系，讀的時候才翻譯（createBook 與次導覽只傳遞物件，不會在載入時讀它）。
const BASE_BOOK = createBook<HelpChapterKey>(HELP_PATH, '', [
  {
    key: 'start',
    get label() {
      return t`開始使用`;
    },
    items: [
      {
        key: 'quick-start',
        get label() {
          return t`快速上手`;
        },
        path: `${HELP_PATH}/quick-start`,
      },
    ],
  },
]);

/** 使用說明的每一章，依組、照這個順序排在次導覽；第一組的第一章是 /help 打開時看到的。 */
export const HELP_BOOK: typeof BASE_BOOK = {
  ...BASE_BOOK,
  get label() {
    return helpLabel();
  },
};

export const HELP_CHAPTERS: readonly HelpChapter[] = HELP_BOOK.chapters;

/** 網址的那一段對到哪一章；沒有那一段是第一章，不認得的是 undefined（找不到的頁）。 */
export function findHelpChapter(segment: string | undefined): HelpChapter | undefined {
  return HELP_BOOK.find(segment);
}
