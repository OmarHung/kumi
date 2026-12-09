import { msg } from '@lingui/core/macro';
import type { Reference } from '../../LearnParts';

/** Scrum 章的延伸閱讀；網址都已確認過。 */
export const SCRUM_REFERENCES: readonly Reference[] = [
  {
    key: 'guide-zh',
    title: 'Scrum 指南 2020（繁體中文）',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://scrumguides.org/docs/scrumguide/v2020/2020-Scrum-Guide-Chinese-Traditional.pdf',
    kind: 'pdf',
    source: 'Scrum Guides',
    language: msg`繁體中文`,
    description: msg`Scrum 唯一的官方定義，繁中全文。`,
  },
  {
    key: 'guide-en',
    title: 'The Scrum Guide',
    url: 'https://scrumguides.org/scrum-guide.html',
    kind: 'guide',
    source: 'Scrum Guides',
    language: msg`英文`,
    description: msg`同一份的英文原文網頁版。`,
  },
  {
    key: 'framework',
    title: 'The Scrum Framework: Roles, Meetings, Artifacts',
    url: 'https://www.mountaingoatsoftware.com/agile/scrum',
    kind: 'article',
    source: 'Mountain Goat Software',
    language: msg`英文`,
    description: msg`角色、會議、產出物的整理。`,
  },
  {
    key: 'dod',
    title: 'What is the Definition of Done (DoD) in Agile?',
    url: 'https://www.atlassian.com/agile/project-management/definition-of-done',
    kind: 'article',
    source: 'Atlassian',
    language: msg`英文`,
    description: msg`完成的定義是什麼、怎麼寫。`,
  },
  {
    key: 'wikipedia',
    title: 'Scrum（維基百科）',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://zh.wikipedia.org/zh-tw/Scrum',
    kind: 'article',
    source: '維基百科',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    language: msg`繁體中文`,
    description: msg`Scrum 的概觀與來歷。`,
  },
  {
    key: 'overview-video',
    title: 'A Brief Overview of the Scrum Framework',
    url: 'https://www.youtube.com/watch?v=gy1c4_YixCo',
    kind: 'video',
    source: 'Scrum.org',
    language: msg`英文`,
    length: msg`約 2 分鐘`,
    description: msg`Scrum 官方組織的短介紹。`,
  },
];
