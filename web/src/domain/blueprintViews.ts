import type { ProjectBlueprint, ViewDefinition, ViewFilter, ViewSort } from '../api/blueprint';
import type { ItemSort, ProjectRoleKey, SavedViewQuery } from '../api/types';
import { parseBoardGroup, STATE_GROUP, type BoardGroup } from './boardGroup';
import { OPEN_CATEGORIES } from './dueFilter';
import { fieldSort, isSortableField, NO_FIELD_FILTERS } from './fieldFilters';
import { joinFilterKeys } from './filterKeys';
import { EMPTY_FILTERS, SORT_FIELDS } from './itemFilters';
import { queryFromBoardFilters, queryFromTableFilters, type ViewState } from './savedViews';
import { boardWorkflows, filterableStates, workflowTypes } from './workflow';

/**
 * 藍圖裡寫的檢視，換成專案頁套用得了的樣子（版面加條件，和自己存的檢視同一種）。
 * 編號帶前綴：和自己存的檢視放在同一個選單裡，分得出哪些不能改名、刪除。
 */
export interface BlueprintViewPreset extends ViewState {
  readonly id: string;
  readonly name: string;
  readonly layout: 'table' | 'board';
  /**
   * 表格要顯示的欄（表格的欄位編號，features/item-table/columns.tsx）；藍圖沒寫欄位（或是看板）時是 null，套用時不動欄位。
   * 編號與標題一定顯示，不在這裡。
   */
  readonly columns: readonly string[] | null;
}

const ID_PREFIX = 'blueprint:';

/** 藍圖裡這個 key 的檢視在選單裡的編號。 */
export function blueprintViewId(key: string): string {
  return `${ID_PREFIX}${key}`;
}

export function isBlueprintViewId(id: string): boolean {
  return id.startsWith(ID_PREFIX);
}

/** 藍圖的欄位名稱 → 表格的欄位編號。標題一定顯示、說明沒有欄，都不算。 */
const CORE_COLUMN_IDS: Readonly<Record<string, string | null>> = {
  title: null,
  description: null,
  state: 'state',
  assignee: 'assignee',
  priority: 'priority',
  start_date: 'start_date',
  due_date: 'due_date',
  estimate: 'estimate',
  parent: 'parent',
  item_type: 'type',
};

/** 自訂欄位在表格裡的欄位編號（和 columns.tsx 的 fieldColumns 同一種寫法）。 */
export function fieldColumnId(key: string): string {
  return `field:${key}`;
}

function columnsOf(view: ViewDefinition, blueprint: ProjectBlueprint): readonly string[] | null {
  const names = view.columns ?? [];
  if (view.type !== 'table' || names.length === 0) return null;
  return names.flatMap((name) => {
    if (name in CORE_COLUMN_IDS) return CORE_COLUMN_IDS[name] ?? [];
    return blueprint.fields.some((field) => field.key === name) ? [fieldColumnId(name)] : [];
  });
}

/** 沒有專案角色（組織管理員不是成員）的人全部看得到；visibleTo 只決定選單列不列，不是權限。 */
function isVisibleTo(view: ViewDefinition, role: ProjectRoleKey | null): boolean {
  return view.visibleTo === undefined || role === null || view.visibleTo.includes(role);
}

/** 沒限制類型（沒寫，或列了全部）是 null；不然是那幾個類型（照藍圖的順序，和篩選列勾出來的寫法一樣）。 */
function typeOf(filter: ViewFilter, blueprint: ProjectBlueprint): string | null {
  const wanted = filter.itemTypes ?? [];
  const known = blueprint.itemTypes.map((itemType) => itemType.key);
  if (wanted.length === 0 || known.every((key) => wanted.includes(key))) return null;
  return joinFilterKeys(known.filter((key) => wanted.includes(key)));
}

interface StateCondition {
  readonly state: string | null;
  readonly open: boolean;
}

const NO_STATE_CONDITION: StateCondition = { state: null, open: false };

/**
 * 狀態與狀態類別的條件，算成「留下哪些狀態」再找畫面上有的說法：全部（沒有條件）、還沒結束的、不然就是那幾個狀態。
 * 一個狀態都不留（藍圖寫的條件對不到任何狀態）回 undefined。
 */
function stateConditionOf(filter: ViewFilter, blueprint: ProjectBlueprint, type: string | null): StateCondition | undefined {
  const states = filter.states ?? [];
  const categories = filter.stateCategories ?? [];
  if (states.length === 0 && categories.length === 0) return NO_STATE_CONDITION;
  const candidates = filterableStates(blueprint, type);
  const kept = candidates.filter(
    (state) => (states.length === 0 || states.includes(state.key)) && (categories.length === 0 || categories.includes(state.category)),
  );
  if (kept.length === candidates.length) return NO_STATE_CONDITION;
  if (kept.length === 0) return undefined;
  const open = candidates.filter((state) => OPEN_CATEGORIES.includes(state.category));
  const isOpenSet = kept.length > 1 && kept.length === open.length && kept.every((state) => open.includes(state));
  return isOpenSet ? { state: null, open: true } : { state: joinFilterKeys(kept.map((state) => state.key)), open: false };
}

/** 只用第一個排序（畫面一次排一欄）；那一欄不能排序時不排，不改用後面的（順序的意思會變）。 */
function sortOf(sorts: readonly ViewSort[], blueprint: ProjectBlueprint): ItemSort | null {
  const [first] = sorts;
  if (first === undefined) return null;
  const core = SORT_FIELDS.find((field) => field === first.field);
  if (core !== undefined) return { field: core, direction: first.direction };
  const custom = blueprint.fields.find((field) => field.key === first.field);
  return custom !== undefined && isSortableField(custom) ? { field: fieldSort(custom.key), direction: first.direction } : null;
}

/** 藍圖的 groupBy 是 state、assignee、item_type 或單選欄位的 key；看板沒有依類型分欄，退回依狀態。 */
function groupOf(groupBy: string | undefined): BoardGroup {
  if (groupBy === undefined || groupBy === 'state' || groupBy === 'item_type') return STATE_GROUP;
  return parseBoardGroup(groupBy === 'assignee' ? groupBy : fieldSort(groupBy));
}

function tableQuery(view: ViewDefinition, blueprint: ProjectBlueprint): SavedViewQuery | null {
  const filter = view.filter ?? {};
  const type = typeOf(filter, blueprint);
  const condition = stateConditionOf(filter, blueprint, type);
  if (condition === undefined) return null;
  return queryFromTableFilters({
    ...EMPTY_FILTERS,
    type,
    state: condition.state,
    open: condition.open,
    assignee: filter.assignee ?? null,
    sort: sortOf(view.sort ?? [], blueprint),
  });
}

/** 看板一次看一個流程、依狀態分欄，沒有類型與狀態的條件：類型只能是全部或預設流程的那幾個，狀態不能有條件。 */
function boardQuery(view: ViewDefinition, blueprint: ProjectBlueprint): SavedViewQuery | null {
  const filter = view.filter ?? {};
  const wanted = [...new Set(filter.itemTypes ?? [])];
  const defaultWorkflow = boardWorkflows(blueprint)[0];
  const defaultTypes = defaultWorkflow === undefined ? [] : workflowTypes(blueprint, defaultWorkflow.key).map((itemType) => itemType.key);
  const isDefaultBoard = wanted.length === defaultTypes.length && defaultTypes.every((key) => wanted.includes(key));
  if (typeOf(filter, blueprint) !== null && !isDefaultBoard) return null;
  const condition = stateConditionOf(filter, blueprint, null);
  if (condition === undefined || condition.state !== null || condition.open) return null;
  return queryFromBoardFilters({
    workflow: null,
    assignee: filter.assignee ?? null,
    createdBy: null,
    due: null,
    priority: null,
    cycle: null,
    milestone: null,
    fields: NO_FIELD_FILTERS,
    group: groupOf(view.groupBy),
    q: '',
  });
}

/**
 * 這個角色在專案頁看得到的藍圖檢視，照藍圖的順序。
 * 篩選條件畫面上表達不出來的檢視（看板篩狀態、篩不是預設流程的類型；條件對不到任何狀態）不列：
 * 套用出來的項目和藍圖寫的不一樣，比沒有這個檢視更糟。
 * 欄位的顯示（columns）跟著帶出來：套用時把這個瀏覽器「顯示的欄位」換成它（ViewMenu），之後照樣可以自己調。
 */
export function blueprintViewPresets(blueprint: ProjectBlueprint, role: ProjectRoleKey | null): readonly BlueprintViewPreset[] {
  return (blueprint.views ?? []).flatMap((view): BlueprintViewPreset[] => {
    if (!isVisibleTo(view, role)) return [];
    const query = view.type === 'table' ? tableQuery(view, blueprint) : boardQuery(view, blueprint);
    return query === null ? [] : [{ id: blueprintViewId(view.key), name: view.name, layout: view.type, query, columns: columnsOf(view, blueprint) }];
  });
}
