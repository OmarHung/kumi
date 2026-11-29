import type { ReactNode } from 'react';
import { BookPage } from './BookPage';
import { QuickStart } from './chapters/QuickStart';
import { HELP_BOOK, HELP_LABEL, type HelpChapterKey } from './helpChapters';

const CHAPTERS: Readonly<Record<HelpChapterKey, () => ReactNode>> = {
  'quick-start': () => <QuickStart />,
};

/** 使用說明（docs/DESIGN.md 6.2「使用說明」）：給第一次用的人看的手冊，一章一頁。 */
export function HelpPage() {
  return <BookPage book={HELP_BOOK} chapters={CHAPTERS} selectLabel={`${HELP_LABEL}的章節`} backLabel={`回到${HELP_LABEL}`} />;
}
