import { msg } from '@lingui/core/macro';
import type { Reference } from '../../LearnParts';

/** 看板章的延伸閱讀；網址都已確認過。 */
export const KANBAN_REFERENCES: readonly Reference[] = [
  {
    key: 'kanban-guide',
    title: 'The Kanban Guide',
    url: 'https://kanbanguides.org/the-kanban-guide/2025.5/',
    kind: 'guide',
    source: 'kanbanguides.org',
    language: msg`英文`,
    description: msg`看板最精簡的官方定義：流程、WIP、流動的指標。`,
  },
  {
    key: 'wip-limits',
    title: 'Working with WIP limits for kanban',
    url: 'https://www.atlassian.com/agile/kanban/wip-limits',
    kind: 'article',
    source: 'Atlassian',
    language: msg`英文`,
    description: msg`為什麼要限制同時進行的工作、上限怎麼設。`,
  },
  {
    key: 'asana-kanban',
    title: '看板是什麼？完整指南',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://asana.com/zh-tw/resources/what-is-kanban',
    kind: 'article',
    source: 'Asana',
    language: msg`繁體中文`,
    description: msg`看板的原則、WIP 與建立步驟。`,
  },
  {
    key: 'kanban-vs-scrum',
    title: 'Kanban vs. Scrum',
    url: 'https://www.atlassian.com/agile/kanban/kanban-vs-scrum',
    kind: 'article',
    source: 'Atlassian',
    language: msg`英文`,
    description: msg`兩種方式的差別與怎麼選。`,
  },
  {
    key: 'kanban-board-video',
    title: 'What is a Kanban Board?',
    url: 'https://www.youtube.com/watch?v=Bcid33tgq8A',
    kind: 'video',
    source: 'Atlassian',
    language: msg`英文`,
    length: msg`約 6 分鐘`,
    description: msg`看板的欄、卡片與 WIP。`,
  },
];
