import { useLingui } from '@lingui/react/macro';
import { lazy, Suspense, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { ProjectDetail } from '../../api/types';
import { SelectField } from '../../components/Field/Field';
import { NavTabs } from '../../components/NavTabs/NavTabs';
import { PageLayout } from '../../components/PageLayout/PageLayout';
import { LoadingState } from '../../components/StatusViews/StatusViews';
import { Toolbar, ToolbarDivider } from '../../components/Toolbar/Toolbar';
import { useLayoutTier, type LayoutTier } from '../../lib/useLayoutTier';
import { useIsCompact } from '../../lib/useMediaQuery';
import { useToday } from '../../lib/useToday';
import { queryFromBoardFilters, queryFromTableFilters, type ViewState } from '../../domain/savedViews';
import { switchViewParams, viewFromSearchParams, type ProjectView } from '../../domain/projectView';
import { BoardToolbarControls } from '../board/BoardToolbar';
import { useBoardFilters } from '../board/useBoardFilters';
import { BulkActionBar } from '../bulk-edit/BulkActionBar';
import { ItemPanelHost } from '../item-page/ItemPanelHost';
import { AddItemDialog } from '../item-table/AddItemDialog';
import { ItemTableView } from '../item-table/ItemTableView';
import { hideableColumns } from '../item-table/columns';
import { visibilityShowingOnly } from '../item-table/columnVisibility';
import { ItemToolbarControls, ItemToolbarEnd } from '../item-table/ItemToolbar';
import { NewItemFab } from '../item-table/NewItemFab';
import { abilitiesOf, ProjectTableProvider } from '../item-table/ProjectTableContext';
import { useItemTableState } from '../item-table/useItemTableState';
import { ViewMenu } from '../saved-views/ViewMenu';
import { panelItemOf, searchWithPanelItem } from '../work-items/itemLinks';
import { useRememberProjectView } from './projectViewPreference';
import { EMPTY_FILTERS } from '../../domain/itemFilters';

// 看板帶著拖曳的套件，只有打開看板的人才需要：拆成另一個檔案，表格與其他頁面不必先下載它。
// 工具列上的看板篩選（BoardToolbar、useBoardFilters）不帶拖曳的套件，直接匯入。
const BoardView = lazy(() => import('../board/BoardView').then((module) => ({ default: module.BoardView })));
// 行事曆與時間軸一樣是 lazy：只有打開它們的人才下載。兩者的 props 一樣（ProjectDateViewProps，見 features/calendar/CalendarView.tsx）。
const CalendarView = lazy(() => import('../calendar/CalendarView').then((module) => ({ default: module.CalendarView })));
const TimelineView = lazy(() => import('../timeline/TimelineView').then((module) => ({ default: module.TimelineView })));

/**
 * 表格、看板、行事曆與時間軸的切換。寬螢幕是連結的分頁：網址就是狀態，可以在新分頁打開、上一頁回到原本的檢視。
 * 48rem 以下（手機）是一個下拉（標籤視覺上隱藏）：四個分頁加「檢視」會把第一列排滿，「篩選」掉到第二列、內容整個往下推（docs/DESIGN.md 6.1）；
 * 選了就導到同樣的網址，所以帶過去的條件與記住上次的版面都和分頁一樣。
 * 開著的項目面板（item）跟著帶過去：換檢視不該把正在看的項目關掉。
 */
function ViewSwitch({ view }: { readonly view: ProjectView }) {
  const { t } = useLingui();
  const views: readonly { readonly view: ProjectView; readonly label: string }[] = [
    { view: 'table', label: t`表格` },
    { view: 'board', label: t`看板` },
    { view: 'calendar', label: t`行事曆` },
    { view: 'timeline', label: t`時間軸` },
  ];
  const [searchParams] = useSearchParams();
  const isPhone = useLayoutTier() === 'phone';
  const navigate = useNavigate();
  const panelItem = panelItemOf(searchParams);
  const tabs = views.map((option) => {
    const isCurrent = option.view === view;
    // 目前的檢視連到自己（條件不變）；另一個只帶兩邊都有的條件。
    const params = isCurrent ? searchParams : switchViewParams(searchParams, option.view);
    const search = isCurrent ? `?${params.toString()}` : searchWithPanelItem(`?${params.toString()}`, panelItem);
    return { key: option.view, label: option.label, to: { search }, isCurrent };
  });
  if (!isPhone) {
    return <NavTabs label={t`版面`} tabs={tabs} />;
  }
  return (
    <SelectField
      label={t`版面`}
      size="sm"
      isLabelHidden
      value={view}
      options={tabs.map((tab) => ({ value: tab.key, label: tab.label }))}
      onChange={(next) => {
        const target = tabs.find((tab) => tab.key === next);
        if (target !== undefined && !target.isCurrent) {
          void navigate(target.to);
        }
      }}
    />
  );
}

/** 套用了寫明欄位的專案檢視：能隱藏的欄裡只顯示這幾欄，記在這個瀏覽器（和自己在「顯示的欄位」勾的一樣）。 */
function showOnlyColumns(table: ReturnType<typeof useItemTableState>, columnIds: readonly string[]) {
  table.setVisibility(visibilityShowingOnly(hideableColumns(table.columns).map((column) => column.id), columnIds));
}

interface ProjectWorkspaceProps {
  readonly detail: ProjectDetail;
  /** 頁列（PageBar）。 */
  readonly bar: ReactNode;
  /** 內容最上面固定的提示（背景重抓失敗、換頁後的提示）：切換檢視時不重新掛載。 */
  readonly notices: ReactNode;
  readonly onOpenMembers: () => void;
}

interface NewItemEntryProps {
  readonly table: ReturnType<typeof useItemTableState>;
  readonly canCreate: boolean;
  readonly tier: LayoutTier;
  readonly isTable: boolean;
}

/**
 * 新增項目（64rem 以下）：右下角的浮動按鈕與它打開的對話框，四種檢視共用：手機是圓形，平板（48～64rem）是帶字的膠囊；
 * 對話框不跟著寬窄換掉（視窗變寬時開著的對話框與打到一半的內容都留著）。
 * 表格以外的檢視不帶表格的條件：畫面上看不到那些條件，預設的負責人、日期與「不符合目前的條件」都會照看不見的東西算；新增之後重新讀清單。
 */
function NewItemEntry({ table, canCreate, tier, isTable }: NewItemEntryProps) {
  if (!canCreate) return null;
  return (
    <>
      {tier !== 'wide' && (
        <NewItemFab variant={tier === 'tablet' ? 'extended' : 'round'} onOpen={() => { table.quickAdd.setIsDialogOpen(true); }} />
      )}
      {table.quickAdd.isDialogOpen && (
        <AddItemDialog filters={isTable ? table.filters : EMPTY_FILTERS} state={table.quickAdd} refetchesAll={!isTable} />
      )}
    </>
  );
}

/** 看板、行事曆、時間軸的程式碼是 lazy 載入的：等的時候說在載入哪一種。 */
function ViewLoading({ view }: { readonly view: ProjectView }) {
  const { t } = useLingui();
  const label = { table: '', board: t`正在載入看板…`, calendar: t`正在載入行事曆…`, timeline: t`正在載入時間軸…` }[view];
  return <LoadingState label={label} />;
}

/**
 * 專案頁的版面：頁列、工具列（檢視分頁加上這個檢視的控制項）、內容（表格、看板、行事曆或時間軸，記在網址的 view 參數）。
 * 四種檢視都是工作區頁（剛好一個畫面高；表格自己兩個方向捲，看板每一欄自己直向捲，行事曆與時間軸在內容區裡自己捲），用同一個 PageLayout，
 * 切換時工具列上的分頁是同一個元素（焦點與報讀軟體的位置不會跳走）。
 * 外殼（ProjectPage）已經處理好載入、錯誤與找不到，這裡拿到的一定是載入好的專案。
 */
export function ProjectWorkspace({ detail, bar, notices, onOpenMembers }: ProjectWorkspaceProps) {
  const [searchParams] = useSearchParams();
  const isCompact = useIsCompact();
  const tier = useLayoutTier();
  const view = viewFromSearchParams(searchParams);
  const isTable = view === 'table';
  const table = useItemTableState(detail);
  const board = useBoardFilters(detail);
  // 整張表與整個看板用同一個「今天」，過期的標示才一致；回到分頁時重取，開過夜的頁面不會還查昨天的「今天到期」。
  const todayDate = useToday();
  const projectKey = detail.project.key;
  // 記住這個專案上次用的檢視：側欄與麵包屑的專案連結照它開（projectViewPreference.ts）。
  useRememberProjectView(projectKey, view, searchParams.has('view'));
  // 存檢視、比對檢視用的：目前畫面上的版面與條件。
  const current: ViewState = isTable
    ? { layout: 'table', query: queryFromTableFilters(table.filters) }
    : { layout: view, query: queryFromBoardFilters(board.filters) };
  // 選了項目時，工具列那一列換成批次動作列（同一個位置、同樣高度）；窄螢幕的清單不能多選。
  const isSelecting = isTable && !isCompact && table.selection.count > 0;
  const toolbar = isSelecting ? (
    <Toolbar>
      <BulkActionBar selection={table.selection} bulk={table.bulk} />
    </Toolbar>
  ) : (
    <Toolbar isScrollable end={isTable && !isCompact ? <ItemToolbarEnd table={table} /> : undefined}>
      <ViewSwitch view={view} />
      {tier === 'wide' && <ToolbarDivider />}
      <ViewMenu key={projectKey} current={current} onShowColumns={(ids) => { showOnlyColumns(table, ids); }} />
      {isTable ? <ItemToolbarControls table={table} /> : <BoardToolbarControls board={board} view={view} />}
    </Toolbar>
  );
  const can = abilitiesOf(detail);
  return (
    <ProjectTableProvider value={{ detail, can, todayDate, onOpenMembers }}>
      <PageLayout variant="workspace" bar={bar} toolbar={toolbar}>
        {/* 點表格的編號、看板卡片的標題、行事曆與時間軸上的項目在右邊開項目面板；各檢視共用同一個面板，切換檢視時面板不重新掛上。 */}
        <ItemPanelHost layout="fill" projectKey={projectKey}>
          {notices}
          {isTable ? (
            <ItemTableView table={table} />
          ) : (
            <Suspense fallback={<ViewLoading view={view} />}>
              {view === 'board' && <BoardView board={board} />}
              {view === 'calendar' && <CalendarView projectKey={projectKey} filters={board.filters} todayDate={todayDate} />}
              {view === 'timeline' && <TimelineView projectKey={projectKey} filters={board.filters} todayDate={todayDate} />}
            </Suspense>
          )}
        </ItemPanelHost>
      </PageLayout>
      <NewItemEntry table={table} canCreate={can.create} tier={tier} isTable={isTable} />
    </ProjectTableProvider>
  );
}
