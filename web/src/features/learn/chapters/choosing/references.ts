import { msg } from '@lingui/core/macro';
import type { Reference } from '../../LearnParts';

export const CHOOSING_REFERENCES: readonly Reference[] = [
  {
    key: 'manifesto',
    title: '敏捷軟體開發宣言',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://agilemanifesto.org/iso/zhcht/manifesto.html',
    kind: 'guide',
    source: 'agilemanifesto.org',
    language: msg`繁體中文`,
    description: msg`四組價值，所有敏捷方法的起點，一分鐘就讀完。`,
  },
  {
    key: 'principles',
    title: '敏捷宣言背後的原則',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://agilemanifesto.org/iso/zhcht/principles.html',
    kind: 'guide',
    source: 'agilemanifesto.org',
    language: msg`繁體中文`,
    description: msg`十二條原則：為什麼要小批交付、為什麼歡迎需求變動。`,
  },
  {
    key: 'asana-compare',
    title: '看板、Scrum、敏捷與瀑布法：差異、優缺點與選擇方法',  // i18n-ignore：外部資源自己的名稱與網址，照原文
    url: 'https://asana.com/zh-tw/resources/kanban-vs-scrum',
    kind: 'article',
    source: 'Asana',
    language: msg`繁體中文`,
    description: msg`四種方法並排比較，以及怎麼依團隊的情況選。`,
  },
  {
    key: 'gov-uk',
    title: 'Agile methods: an introduction',
    url: 'https://www.gov.uk/service-manual/agile-delivery/agile-methodologies',
    kind: 'guide',
    source: 'GOV.UK Service Manual',
    language: msg`英文`,
    description: msg`英國政府服務手冊對 Scrum、看板等方法的簡短比較。`,
  },
  {
    key: 'teamgantt-video',
    title: 'Agile vs. Waterfall Methodology Explained',
    url: 'https://www.youtube.com/watch?v=0DnCZq76BOQ',
    kind: 'video',
    source: 'TeamGantt',
    language: msg`英文`,
    length: msg`約 11 分鐘`,
    description: msg`用專案例子講敏捷與瀑布兩種做法差在哪裡。`,
  },
];
