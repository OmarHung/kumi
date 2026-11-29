import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation, useParams } from 'react-router';
import { PageBar } from '../../components/PageBar/PageBar';
import { PageLayout } from '../../components/PageLayout/PageLayout';
import { SubNav, SubNavSelect } from '../../components/SubNav/SubNav';
import { scrollToPageTop } from '../../lib/pageTop';
import { useIsBelowWide } from '../../lib/useMediaQuery';
import { NotFoundPage } from '../errors/NotFoundPage';
import type { Book } from './book';
import styles from './Help.module.css';

/** 換章時捲回最上面（同一個路由、頁面不重新掛上，瀏覽器不會自己捲）；網址帶著錨點時讓瀏覽器捲到那一節。 */
function useScrollTopOnChapterChange(pathname: string, hash: string) {
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (hash === '') scrollToPageTop();
  }, [pathname, hash]);
}

interface BookPageProps<K extends string> {
  readonly book: Book<K>;
  /** 每一章的內容。用函式：只畫打開的那一章。 */
  readonly chapters: Readonly<Record<K, () => ReactNode>>;
  /** 窄螢幕工具列上那個下拉的名稱（「使用說明的章節」）。 */
  readonly selectLabel: string;
  /** 找不到的頁上「回到…」的連結文字。 */
  readonly backLabel: string;
}

/**
 * 一章一頁的閱讀頁（docs/DESIGN.md 6.2「使用說明」「學習中心」），版面和設定中心一樣：
 * 寬螢幕左邊是章節的次導覽，窄螢幕換成工具列上的下拉。內容是程式裡寫好的元件（不是 Markdown）：
 * 裡面提到的頁面直接連到那一頁，標題也是頁面真正的結構。
 */
export function BookPage<K extends string>({ book, chapters, selectLabel, backLabel }: BookPageProps<K>) {
  const { chapter: segment } = useParams();
  const { pathname, hash } = useLocation();
  useScrollTopOnChapterChange(pathname, hash);
  const isBelowWide = useIsBelowWide();
  const chapter = book.find(segment);

  if (chapter === undefined) {
    return <NotFoundPage title="找不到這一章" message="網址可能打錯了，或是這一章已經改名。" backTo={book.path} backLabel={backLabel} />;
  }

  return (
    <PageLayout
      variant="reading"
      bar={<PageBar title={chapter.label} documentTitle={`${chapter.label} · ${book.label}`} crumbs={[{ label: book.label }]} />}
      toolbar={
        isBelowWide ? <SubNavSelect label={book.label} selectLabel={selectLabel} groups={book.groups} currentKey={chapter.key} /> : undefined
      }
    >
      <div className={styles.help} data-has-nav={!isBelowWide}>
        {!isBelowWide && <SubNav label={book.label} groups={book.groups} currentKey={chapter.key} />}
        <article className={styles.article} aria-label={chapter.label}>
          {chapters[chapter.key]()}
        </article>
      </div>
    </PageLayout>
  );
}
