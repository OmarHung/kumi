import { t } from '@lingui/core/macro';
import type { MemberAddition, NewItemDraft } from '../../api/aiTypes';
import type { Cycle, Milestone } from '../../api/planning';
import type { FieldValue, Member, ProjectDetail } from '../../api/types';
import { formatDate } from '../../domain/dates';
import { fieldDefinition, formatFieldValue, formatNumber, notAMember } from '../../domain/fields';
import { PRIORITY_LABELS } from '../../domain/labels';
import { joinNames } from '../../domain/listText';

/** 縮排最多幾層：卡片在 320px 寬的浮動面板裡也排得下。 */
export const MAX_INDENT_DEPTH = 3;

/** 每個項目在卡片上的樣子：縮排層數（掛在前面的項目底下才縮排）與第二行小字的各段。 */
export interface NewItemRow {
  readonly typeName: string;
  readonly title: string;
  readonly depth: number;
  readonly details: readonly string[];
  /** 掛在既有項目底下時的編號（畫成連結）；掛在前面的項目底下時是 null。 */
  readonly parentKey: string | null;
  /** 掛在前面的項目底下時，那個項目的標題。 */
  readonly parentTitle: string | null;
  readonly description: string | null;
}

/** parentRef 指到的項目的列號；找不到、指到自己或之後的項目（資料不合規格）時是 -1，當作沒有上層。 */
function parentIndexOf(drafts: readonly NewItemDraft[], index: number): number {
  const ref = drafts[index]?.parentRef ?? null;
  if (ref === null) return -1;
  const found = drafts.findIndex((draft) => draft.ref === ref);
  return found >= 0 && found < index ? found : -1;
}

function depthOf(drafts: readonly NewItemDraft[], index: number): number {
  let depth = 0;
  let current = parentIndexOf(drafts, index);
  // 上層一定在前面（parentIndexOf 擋了其他情況），迴圈一定會結束。
  while (current >= 0) {
    depth += 1;
    current = parentIndexOf(drafts, current);
  }
  return Math.min(depth, MAX_INDENT_DEPTH);
}

/** 專案（藍圖與成員）讀取的狀態：還沒讀到與讀失敗時不能對負責人下「不是成員」的結論。 */
export type ProjectLoadState = 'loading' | 'error' | 'ready';

/** 只收看得懂的值：字串、有限的數字、布林、字串陣列；null、空字串、物件之類回 null（略過這一欄）。 */
function plainValue(value: unknown): FieldValue | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    const texts = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim() !== '');
    return texts.length === 0 ? null : texts;
  }
  return null;
}

function customDetails(draft: NewItemDraft, detail: ProjectDetail | undefined, members: readonly Member[]): readonly string[] {
  return Object.entries(draft.fields).flatMap(([key, raw]) => {
    const value = plainValue(raw);
    if (value === null) return [];
    const definition = detail === undefined ? undefined : fieldDefinition(detail.blueprint, key);
    const fieldName = definition?.name ?? key;
    if (definition === undefined) {
      const valueText = Array.isArray(value) ? joinNames(value) : String(value);
      return [t`${fieldName}：${valueText}`];
    }
    const valueText = formatFieldValue(definition, value, members);
    return [t`${fieldName}：${valueText}`];
  });
}

function assigneeDetail(
  assigneeId: string,
  state: ProjectLoadState,
  members: readonly Member[],
  additions: readonly MemberAddition[],
): string {
  // 要先加入的人還不是成員，查成員會說成「不是成員的人」；名字在建議裡就有，不必等專案讀到。
  const added = additions.find((addition) => addition.personId === assigneeId);
  if (added !== undefined) {
    const addedName = added.displayName ?? t`（未知）`;
    return t`負責人：${addedName}（先加入專案）`;
  }
  if (state === 'loading') return t`負責人：載入中…`;
  if (state === 'error') return t`負責人：（讀不到成員名單）`;
  const assigneeName = members.find((member) => member.personId === assigneeId)?.displayName ?? notAMember();
  return t`負責人：${assigneeName}`;
}

function coreDetails(
  draft: NewItemDraft,
  state: ProjectLoadState,
  members: readonly Member[],
  additions: readonly MemberAddition[],
): readonly string[] {
  const details: string[] = [];
  if (draft.assigneeId !== null) details.push(assigneeDetail(draft.assigneeId, state, members, additions));
  const priority = draft.priority === null ? undefined : (PRIORITY_LABELS as Readonly<Record<string, string | undefined>>)[draft.priority];
  if (priority !== undefined) details.push(t`優先度：${priority}`);
  if (draft.startDate !== null) {
    const startDate = formatDate(draft.startDate);
    details.push(t`開始日：${startDate}`);
  }
  if (draft.dueDate !== null) {
    const dueDate = formatDate(draft.dueDate);
    details.push(t`到期日：${dueDate}`);
  }
  if (draft.estimate !== null) {
    const estimate = formatNumber(draft.estimate);
    details.push(t`估計：${estimate}`);
  }
  return details;
}

/** 週期與里程碑的名稱來源；還沒讀到或讀不到時是 undefined，畫面只寫「週期」「里程碑」。 */
export interface PlanningNames {
  readonly cycles?: readonly Cycle[];
  readonly milestones?: readonly Milestone[];
}

function planningDetails(draft: NewItemDraft, names: PlanningNames): readonly string[] {
  const details: string[] = [];
  if (draft.cycleId !== null) {
    const name = names.cycles?.find((cycle) => cycle.id === draft.cycleId)?.name;
    details.push(name === undefined ? t`週期` : t`週期 ${name}`);
  }
  if (draft.milestoneId !== null) {
    const name = names.milestones?.find((milestone) => milestone.id === draft.milestoneId)?.name;
    details.push(name === undefined ? t`里程碑` : t`里程碑 ${name}`);
  }
  return details;
}

/** 建好項目後要附上的檔案（這則對話裡上傳的）；沒有就不寫。 */
function attachmentDetails(draft: NewItemDraft): readonly string[] {
  const names = draft.attachments.map((attachment) => attachment.fileName ?? t`（檔案）`);
  if (names.length === 0) return [];
  const fileNames = joinNames(names);
  return [t`附件：${fileNames}`];
}

/** 建議裡的項目轉成卡片上的列；藍圖還沒讀到時類型與欄位先寫原本的 key。 */
export function newItemRows(
  drafts: readonly NewItemDraft[],
  detail: ProjectDetail | undefined,
  state: ProjectLoadState = detail === undefined ? 'loading' : 'ready',
  planning: PlanningNames = {},
  additions: readonly MemberAddition[] = [],
): readonly NewItemRow[] {
  const members = detail?.members ?? [];
  return drafts.map((draft, index) => {
    const parentIndex = parentIndexOf(drafts, index);
    const description = draft.description !== null && draft.description.trim() !== '' ? draft.description : null;
    return {
      typeName: detail?.blueprint.itemTypes.find((type) => type.key === draft.type)?.name ?? draft.type,
      title: draft.title,
      depth: depthOf(drafts, index),
      details: [
        ...coreDetails(draft, state, members, additions),
        ...planningDetails(draft, planning),
        ...customDetails(draft, detail, members),
        ...attachmentDetails(draft),
      ],
      parentKey: parentIndex >= 0 ? null : draft.parentKey,
      parentTitle: parentIndex >= 0 ? (drafts[parentIndex]?.title ?? null) : null,
      description,
    };
  });
}
