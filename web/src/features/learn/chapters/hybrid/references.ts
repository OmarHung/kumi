import type { Reference } from '../../LearnParts';

export const HYBRID_REFERENCES: readonly Reference[] = [
  {
    key: 'ibm',
    title: 'Using Waterfall and Agile practices',
    url: 'https://developer.ibm.com/articles/using-waterfall-and-agile-practices/',
    kind: 'article',
    source: 'IBM Developer',
    language: '英文',
    description: '實際案例：基礎建設先用瀑布，交出最小可用版本後改用 Scrum',
  },
  {
    key: 'teamgantt',
    title: 'Hybrid approach',
    url: 'https://teamgantt.com/waterfall-agile-guide/hybrid-approach',
    kind: 'article',
    source: 'TeamGantt',
    language: '英文',
    description: '前段用階段、開發用衝刺，客戶在各里程碑核准，適合接案團隊（後半是產品介紹，看前半就好）',
  },
  {
    key: 'lark',
    title: '瀑布式與敏捷式：該選擇哪種方法論？',
    url: 'https://www.larksuite.com/zh_tw/blog/waterfall-vs-agile',
    kind: 'article',
    source: 'Lark',
    language: '繁體中文',
    description: '兩者的流程比較，也談到混合的做法',
  },
  {
    key: 'openproject',
    title: 'What is hybrid project management?',
    url: 'https://www.openproject.org/blog/what-is-hybrid-project-management/',
    kind: 'article',
    source: 'OpenProject',
    language: '英文',
    description: '先定範圍與需求，再用衝刺開發與測試',
  },
  {
    key: 'gov-uk-agile',
    title: 'Agile methods: an introduction',
    url: 'https://www.gov.uk/service-manual/agile-delivery/agile-methodologies',
    kind: 'guide',
    source: 'GOV.UK Service Manual',
    language: '英文',
    description: '各種方法的取捨，可以混著用',
  },
];
