import { msg, t } from '@lingui/core/macro';
import type { AiEffort, AiOptionKind, AiProviderKind } from '../../api/aiTypes';
import { lazyLabels } from '../../i18n/lazyLabels';

/** 能存成連線的供應商在畫面上的名稱（AiProviderKind；本機的引擎不能存成連線，見 OPTION_LABELS）。 */
export const PROVIDER_LABELS = lazyLabels<AiProviderKind>({
  anthropic: msg`Anthropic`,
  openai: msg`OpenAI`,
  google: msg`Google Gemini`,
  openai_compatible: msg`OpenAI 相容`,
  openrouter: msg`OpenRouter`,
});

/** 能選的種類（AiOptionKind）：供應商加上自己電腦上的 Claude Code、Codex。 */
// 不能 `...PROVIDER_LABELS`：展開在模組載入時就讀了 getter，會把原文凍結住，所以各寫一份描述。
export const OPTION_LABELS = lazyLabels<AiOptionKind>({
  anthropic: msg`Anthropic`,
  openai: msg`OpenAI`,
  google: msg`Google Gemini`,
  openai_compatible: msg`OpenAI 相容`,
  openrouter: msg`OpenRouter`,
  claude_code: msg`Claude Code`,
  codex: msg`Codex`,
});

/** 思考深度在畫面上的說法，由淺到深。null（不指定）是「預設」。 */
export const EFFORT_LABELS = lazyLabels<AiEffort>({
  none: msg({ message: '不思考', comment: 'AI 的思考深度' }),
  low: msg({ message: '低', comment: 'AI 的思考深度' }),
  medium: msg({ message: '中', comment: 'AI 的思考深度' }),
  high: msg({ message: '高', comment: 'AI 的思考深度' }),
  xhigh: msg({ message: '很高', comment: 'AI 的思考深度' }),
  max: msg({ message: '最高', comment: 'AI 的思考深度' }),
});

/** 不指定思考深度時的說法。要在畫面上顯示時呼叫這個函式（常數在模組載入時就凍結了語系）。 */
export function defaultEffortLabel(): string {
  return t({ message: '預設', comment: 'AI 的思考深度不指定時的選項' });
}

export function effortLabel(effort: AiEffort | null): string {
  return effort === null ? defaultEffortLabel() : EFFORT_LABELS[effort];
}

/** AI 助理不屬於任何專案的對話（組織層級）在畫面上的說法：面板的專案選單、主機用量。 */
export function noProjectLabel(): string {
  return t`不選專案`;
}

/** 助理用了哪個工具，畫面上的說法；進行中的在後面接「…中」由畫面決定。不認得的名稱照原文。 */
const TOOL_LABELS = lazyLabels<string>({
  get_blueprint: msg`讀取目前的設定`,
  list_templates: msg`查看模板`,
  get_template: msg`讀取模板`,
  describe_usage: msg`查看使用狀況`,
  preview_changeset: msg`預覽修改`,
  propose_changeset: msg`提出變更集`,
  get_item: msg`讀取項目`,
  search_items: msg`搜尋項目`,
  propose_item_changes: msg`建議修改`,
  propose_new_items: msg`建議新增項目`,
  list_projects: msg`查看你的專案清單`,
  propose_project: msg`提出新專案`,
  get_project: msg`讀專案的成員與設定`,
  list_people: msg`查組織的人員`,
  propose_member_changes: msg`建議成員變動`,
  propose_item_deletions: msg`建議刪除項目`,
  propose_bulk_item_changes: msg`建議修改多個項目`,
  withdraw_proposal: msg`撤回建議`,
  my_work: msg`讀我的工作`,
  find_items: msg`查項目`,
  list_comments: msg`讀留言`,
  list_deleted_items: msg`看已刪除的項目`,
  get_project_info: msg`讀專案說明`,
  get_planning: msg`讀週期與里程碑`,
  propose_planning_changes: msg`提出週期與里程碑的變更`,
  propose_comment_changes: msg`提出留言的變更`,
  propose_item_restores: msg`提出復原項目`,
  propose_project_changes: msg`提出專案的變更`,
  list_spaces: msg`看知識庫空間`,
  get_page_tree: msg`看頁面樹`,
  get_page: msg`讀知識庫頁面`,
  list_page_trash: msg`看知識庫垃圾桶`,
  list_saved_views: msg`看存的檢視`,
  list_description_templates: msg`看說明格式`,
  get_overview: msg`看專案總覽`,
  list_notifications: msg`看收件匣`,
  list_changesets: msg`看變更集`,
  propose_knowledge_changes: msg`提出知識庫的變更`,
  propose_people_changes: msg`提出人員的變更`,
  propose_attachment_changes: msg`提出附件的變更`,
  propose_saved_view_changes: msg`提出檢視的變更`,
  propose_description_template_changes: msg`提出說明格式的變更`,
  list_sites: msg`查網站清單`,
  get_site: msg`讀網站`,
  propose_site_changes: msg`提出網站的變更`,
});

/** itemKey：工具的段落帶得到編號時給（get_item 寫「讀取 WEB-12」）；沒有就寫「讀取項目」。 */
export function toolLabel(name: string, itemKey?: string | null): string {
  if (name === 'get_item' && itemKey !== undefined && itemKey !== null) return t`讀取 ${itemKey}`;
  return Object.hasOwn(TOOL_LABELS, name) ? (TOOL_LABELS[name] ?? name) : name;
}

/** 到哪裡拿 API 金鑰（新分頁開）。相容端點沒有固定的地方。 */
export const API_KEY_PAGES: Readonly<Partial<Record<AiProviderKind, string>>> = {
  anthropic: 'https://platform.claude.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  google: 'https://aistudio.google.com/apikey',
  openrouter: 'https://openrouter.ai/settings/keys',
};
