import type { ProjectBlueprint, StateCategory, ViewDefinition, ViewFilter, ViewSort } from '../api/blueprint';
import { byKey, restoreInOrder, sameName, sameSet, type DraftStatus, type SettingsDraft } from './settingsDraft';

/**
 * 設定頁的檢視（藍圖的 views）：專案頁「檢視」選單最前面那一組，專案的成員共用（domain/blueprintViews.ts）。
 * 新增、改名、改版面與條件、刪除與復原。被刪除的欄位、類型、狀態、角色在檢視裡的引用，組變更集時才拿掉（settingsChangeSet.ts）。
 */

export type ViewPatch = Partial<Pick<ViewDefinition, 'name' | 'type' | 'groupBy' | 'sort' | 'columns' | 'visibleTo'>>;

function mapView(draft: SettingsDraft, viewKey: string, update: (view: ViewDefinition) => ViewDefinition): SettingsDraft {
  return { ...draft, views: draft.views.map((view) => (view.key === viewKey ? update(view) : view)) };
}

export function addView(draft: SettingsDraft, view: ViewDefinition): SettingsDraft {
  return { ...draft, views: [...draft.views, view] };
}

/** 給了 undefined 的屬性是拿掉（分欄回到依狀態、visibleTo 回到所有成員）。 */
export function updateView(draft: SettingsDraft, viewKey: string, patch: ViewPatch): SettingsDraft {
  return mapView(draft, viewKey, (view) => withoutUndefined({ ...view, ...patch }));
}

export function updateViewFilter(draft: SettingsDraft, viewKey: string, patch: Partial<ViewFilter>): SettingsDraft {
  return mapView(draft, viewKey, (view) => ({ ...view, filter: withoutUndefined({ ...view.filter, ...patch }) }));
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

export function removeView(draft: SettingsDraft, viewKey: string): SettingsDraft {
  return { ...draft, views: draft.views.filter((view) => view.key !== viewKey) };
}

/** 復原刪除的檢視：回到目前藍圖裡的樣子，放回原本的位置。 */
export function restoreView(base: ProjectBlueprint, draft: SettingsDraft, viewKey: string): SettingsDraft {
  const original = base.views ?? [];
  const view = original.find((candidate) => candidate.key === viewKey);
  return view === undefined ? draft : { ...draft, views: restoreInOrder(draft.views, original, view, byKey) };
}

/** 目前藍圖裡有、草稿裡沒有的檢視，照目前藍圖的順序。 */
export function removedViews(base: ProjectBlueprint, draft: SettingsDraft): readonly ViewDefinition[] {
  return (base.views ?? []).filter((view) => !draft.views.some((candidate) => candidate.key === view.key));
}

function sameSorts(left: readonly ViewSort[] | undefined, right: readonly ViewSort[] | undefined): boolean {
  const before = left ?? [];
  const after = right ?? [];
  return before.length === after.length && before.every((sort, index) => sort.field === after[index]?.field && sort.direction === after[index].direction);
}

function sameFilter(left: ViewFilter | undefined, right: ViewFilter | undefined): boolean {
  return (
    sameSet(left?.itemTypes, right?.itemTypes) &&
    sameSet(left?.states, right?.states) &&
    sameSet(left?.stateCategories, right?.stateCategories) &&
    left?.assignee === right?.assignee
  );
}

/** 依狀態分欄是預設：沒寫和寫 state 是同一件事。 */
function groupOf(view: ViewDefinition): string {
  return view.groupBy ?? 'state';
}

/** 沒寫 visibleTo 是所有成員；空陣列伺服器也當成沒有限制的名單（規則 11），這裡當成同一件事。 */
function sameAudience(left: readonly string[] | undefined, right: readonly string[] | undefined): boolean {
  return sameSet(left, right);
}

function sameView(left: ViewDefinition, right: ViewDefinition): boolean {
  return (
    sameName(left.name, right.name) &&
    left.type === right.type &&
    groupOf(left) === groupOf(right) &&
    sameSorts(left.sort, right.sort) &&
    // 欄位是勾選出來的，先後不算修改（專案頁照表格自己的順序畫）。
    sameSet(left.columns, right.columns) &&
    sameFilter(left.filter, right.filter) &&
    sameAudience(left.visibleTo, right.visibleTo)
  );
}

export function viewStatus(base: ProjectBlueprint, draft: SettingsDraft, viewKey: string): DraftStatus {
  const original = base.views?.find((view) => view.key === viewKey);
  const view = draft.views.find((candidate) => candidate.key === viewKey);
  if (original === undefined) return 'added';
  if (view === undefined) return 'unchanged';
  return sameView(view, original) ? 'unchanged' : 'modified';
}

/** 還沒送出的檢視修改有幾項：新增、改過的與要刪除的各算一項。 */
export function viewChangeCount(base: ProjectBlueprint, draft: SettingsDraft): number {
  return draft.views.filter((view) => viewStatus(base, draft, view.key) !== 'unchanged').length + removedViews(base, draft).length;
}

/** 狀態類別照固定的順序存：勾選的先後不影響送出的內容。 */
export const STATE_CATEGORY_ORDER: readonly StateCategory[] = ['backlog', 'not_started', 'in_progress', 'done', 'canceled'];
