import { msg } from '@lingui/core/macro';
import type { Reference } from '../../LearnParts';

export const WATERFALL_REFERENCES: readonly Reference[] = [
  {
    key: 'wikipedia-zh',
    title: '瀑布模型（維基百科）',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://zh.wikipedia.org/zh-tw/瀑布模型',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    kind: 'article',
    source: '維基百科',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    language: msg`繁體中文`,
    description: msg`瀑布模型的來歷與各階段`,
  },
  {
    key: 'atlassian',
    title: 'What is the Waterfall Methodology?',
    url: 'https://www.atlassian.com/agile/project-management/waterfall-methodology',
    kind: 'article',
    source: 'Atlassian',
    language: msg`英文`,
    description: msg`瀑布的階段、里程碑與優缺點`,
  },
  {
    key: 'phase-gate',
    title: 'Phase-gate process',
    url: 'https://en.wikipedia.org/wiki/Phase-gate_process',
    kind: 'article',
    source: 'Wikipedia',
    language: msg`英文`,
    description: msg`階段之間用關卡做決策`,
  },
  {
    key: 'wbs-asana',
    title: '工作分解結構 (WBS) 完整指南',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://asana.com/zh-tw/resources/work-breakdown-structure',
    kind: 'article',
    source: 'Asana',
    language: msg`繁體中文`,
    description: msg`一步步拆 WBS，有範例`,
  },
  {
    key: 'milestone',
    title: '里程碑（專案管理）（維基百科）',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://zh.wikipedia.org/zh-tw/里程碑_(專案管理)',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    kind: 'article',
    source: '維基百科',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    language: msg`繁體中文`,
    description: msg`里程碑的定義`,
  },
  {
    key: 'gov-uk-discovery',
    title: 'How the discovery phase works',
    url: 'https://www.gov.uk/service-manual/agile-delivery/how-the-discovery-phase-works',
    kind: 'guide',
    source: 'GOV.UK Service Manual',
    language: msg`英文`,
    description: msg`英國政府服務分階段推進、每段結束決定要不要往下走的實例`,
  },
  {
    key: 'wbs-video',
    title: 'What is a Work Breakdown Structure?',
    url: 'https://www.youtube.com/watch?v=tmD0ZA3cdiU',
    kind: 'video',
    source: 'ACM',
    language: msg`英文`,
    length: msg`約 9 分鐘`,
    description: msg`WBS 的大綱與圖表、工作包`,
  },
];
