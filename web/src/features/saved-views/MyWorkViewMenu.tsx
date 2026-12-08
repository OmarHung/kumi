import { useItemTypes, useMyWorkViews, useProjectDetails } from '../../api/queries';
import { defaultMyWorkViewName, hasMyWorkViewConditions, myWorkQueryOf, myWorkViewMatches, myWorkViewParams, type MyWorkViewState } from '../../domain/myWorkViews';
import { filterableStates } from '../../domain/workflow';
import { usePlanning } from '../item-table/usePlanning';
import { useSiteChoices } from '../item-table/useSiteChoices';
import { MY_WORK_VIEW_API } from './useSavedViewMutations';
import { useViewActionsFor } from './useViewActions';
import { ViewMenuShell } from './ViewMenuShell';

interface MyWorkViewMenuProps {
  /** 目前畫面上的版面、條件與表格的分組。 */
  readonly current: MyWorkViewState;
}

/**
 * 「我的工作」工具列上的「檢視」：和專案頁的一樣，只是檢視存在使用者自己名下、不屬於任何專案，
 * 套用時導到 /my-work 加上那組條件，開著的面板照專案頁的做法留著（keepPanelItem）。
 */
export function MyWorkViewMenu({ current }: MyWorkViewMenuProps) {
  const views = useMyWorkViews().data ?? [];
  const { sites } = useSiteChoices();
  const types = useItemTypes().data ?? [];
  // 只有選了專案才會有個別的狀態；名稱要那個專案的藍圖。
  const { project: projectKey, type } = current.filters;
  const details = useProjectDetails(projectKey === null ? [] : [projectKey]);
  const detail = projectKey === null ? undefined : details.get(projectKey);
  const projectStates = detail === undefined ? null : filterableStates(detail.blueprint, type);
  // 週期、里程碑的名稱也要那個專案的清單；還沒讀到或讀不到時給 null（名稱用中性的說法，不說成已刪除）。
  const planning = usePlanning(projectKey ?? '', projectKey !== null);
  const cycles = projectKey === null || planning.isCyclesPending || planning.isCyclesFailed ? null : planning.cycles;
  const milestones = projectKey === null || planning.isMilestonesPending || planning.isMilestonesFailed ? null : planning.milestones;
  const stored = { layout: current.layout, query: myWorkQueryOf(current) };
  const actions = useViewActionsFor({ api: MY_WORK_VIEW_API, current: stored, paramsOf: myWorkViewParams });
  return (
    <ViewMenuShell
      views={views}
      currentLayout={current.layout}
      matches={(view) => myWorkViewMatches(view, current)}
      hasConditions={hasMyWorkViewConditions(current)}
      suggestedName={defaultMyWorkViewName(current, { types, projectStates, sites, cycles, milestones })}
      actions={actions}
    />
  );
}
