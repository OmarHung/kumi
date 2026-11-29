import type { ReactNode } from 'react';
import { BookPage } from '../help/BookPage';
import { Breakdown } from './chapters/Breakdown';
import { Choosing } from './chapters/Choosing';
import { Hybrid } from './chapters/Hybrid';
import { Kanban } from './chapters/Kanban';
import { Scrum } from './chapters/Scrum';
import { Waterfall } from './chapters/Waterfall';
import { LEARN_BOOK, LEARN_LABEL, type LearnChapterKey } from './learnChapters';

const CHAPTERS: Readonly<Record<LearnChapterKey, () => ReactNode>> = {
  choosing: () => <Choosing />,
  breakdown: () => <Breakdown />,
  kanban: () => <Kanban />,
  scrum: () => <Scrum />,
  waterfall: () => <Waterfall />,
  hybrid: () => <Hybrid />,
};

/**
 * 學習中心（docs/DESIGN.md 6.2「學習中心」）：常見的專案管理方式，由淺入深，講到一半就帶到在 Kumi 裡怎麼做，
 * 每章最後附公開、免費的延伸閱讀。版面和使用說明同一套（BookPage）；使用說明教「Kumi 怎麼用」，這裡教「專案怎麼管」。
 */
export function LearnPage() {
  return <BookPage book={LEARN_BOOK} chapters={CHAPTERS} selectLabel={`${LEARN_LABEL}的章節`} backLabel={`回到${LEARN_LABEL}`} />;
}
