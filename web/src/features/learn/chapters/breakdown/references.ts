import { msg } from '@lingui/core/macro';
import type { Reference } from '../../LearnParts';

export const BREAKDOWN_REFERENCES: readonly Reference[] = [
  {
    key: 'atlassian-epics',
    title: 'Epics, Stories, and Initiatives',
    url: 'https://www.atlassian.com/agile/project-management/epics-stories-themes',
    kind: 'article',
    source: 'Atlassian',
    language: msg`英文`,
    description: msg`史詩、故事、任務的層級關係，以及各自拆到什麼程度。`,
  },
  {
    key: 'asana-user-stories',
    title: '使用者故事說明：提示、範本與範例',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://asana.com/zh-tw/resources/user-stories',
    kind: 'article',
    source: 'Asana',
    language: msg`繁體中文`,
    description: msg`使用者故事的寫法、INVEST 檢查與史詩的關係。`,
  },
  {
    key: 'invest',
    title: 'INVEST',
    url: 'https://agilealliance.org/glossary/invest',
    kind: 'guide',
    source: 'Agile Alliance',
    language: msg`英文`,
    description: msg`好的使用者故事要通過的六項檢查。`,
  },
  {
    key: 'wbs',
    title: '工作分解結構',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://zh.wikipedia.org/zh-tw/工作分解結構',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    kind: 'article',
    source: '維基百科',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    language: msg`繁體中文`,
    description: msg`WBS 的定義與做法：把大目標一層一層拆成可以指派的工作。`,
  },
  {
    key: 'moscow',
    title: 'MoSCoW method',
    url: 'https://en.wikipedia.org/wiki/MoSCoW_method',
    kind: 'article',
    source: 'Wikipedia',
    language: msg`英文`,
    description: msg`Must、Should、Could、Won\'t 四類排優先的方法與它的來歷。`,
  },
  {
    key: 'story-points',
    title: 'What are Agile Story Points?',
    url: 'https://www.mountaingoatsoftware.com/blog/what-are-story-points',
    kind: 'article',
    source: 'Mountain Goat Software',
    language: msg`英文`,
    description: msg`故事點數是相對的大小，不是工時，也不用換算成天。`,
  },
  {
    key: 'kniberg-video',
    title: 'Agile Product Ownership in a Nutshell',
    url: 'https://www.youtube.com/watch?v=502ILHjX9EE',
    kind: 'video',
    source: 'Henrik Kniberg',
    language: msg`英文`,
    length: msg`約 16 分鐘`,
    description: msg`用動畫講產品負責人怎麼排優先、怎麼把工作拆小。`,
  },
];
