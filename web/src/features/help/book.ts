import type { SubNavGroup } from '../../components/SubNav/SubNav';

/*
 * 一章一頁的閱讀頁（使用說明、學習中心）共用的章節目錄：依組排在次導覽，第一組的第一章是打開時看到的。
 * 兩本書的版面與行為完全一樣，只有內容不同，所以目錄的算法只有這一份（docs/DESIGN.md 6.2）。
 */

export interface BookChapter<K extends string> {
  readonly key: K;
  /** 次導覽的名稱，也是頁列的 h1 與瀏覽器分頁的標題。 */
  readonly label: string;
  readonly path: string;
}

export interface BookGroup<K extends string> extends SubNavGroup {
  readonly items: readonly BookChapter<K>[];
}

export interface Book<K extends string> {
  /** 網址的根（`/help`、`/learn`），沒有章節的那一段時打開第一章。 */
  readonly path: string;
  /** 書名：頁列的位置、次導覽的名稱與分頁標題的後半。 */
  readonly label: string;
  readonly groups: readonly BookGroup<K>[];
  readonly chapters: readonly BookChapter<K>[];
  /** 網址的那一段對到哪一章；沒有那一段是第一章，不認得的是 undefined（找不到的頁）。 */
  readonly find: (segment: string | undefined) => BookChapter<K> | undefined;
}

export function createBook<K extends string>(path: string, label: string, groups: readonly BookGroup<K>[]): Book<K> {
  const chapters = groups.flatMap((group) => group.items);
  const find = (segment: string | undefined) => {
    if (segment === undefined) return chapters[0];
    return chapters.find((chapter) => chapter.key === segment);
  };
  return { path, label, groups, chapters, find };
}
