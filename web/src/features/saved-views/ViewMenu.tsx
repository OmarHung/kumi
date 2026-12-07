import { useSavedViews } from '../../api/queries';
import { useCurrentUser } from '../../auth/CurrentUser';
import { blueprintViewPresets } from '../../domain/blueprintViews';
import { defaultViewName, hasViewConditions, viewMatches, type ViewState } from '../../domain/savedViews';
import { usePlanning } from '../item-table/usePlanning';
import { useProjectTable } from '../item-table/ProjectTableContext';
import { useSiteChoices } from '../item-table/useSiteChoices';
import { useViewActions } from './useViewActions';
import { ViewMenuShell } from './ViewMenuShell';

interface ViewMenuProps {
  /** 目前畫面上的版面與條件（表格或看板）。 */
  readonly current: ViewState;
  /** 套用了寫明欄位的專案檢視：把表格「顯示的欄位」換成這幾欄（表格的欄位編號）。 */
  readonly onShowColumns: (columnIds: readonly string[]) => void;
}

/**
 * 工具列上的「檢視」：專案的檢視（藍圖裡寫的，照自己的角色列）加上個人存起來的版面與條件。點一個檢視就套用（導去那個網址：上一頁、分享網址照舊）。
 * 目前的條件和某個檢視完全一樣時，選單多了「重新命名」「刪除」；
 * 套用了某個檢視又改了條件時，多一個「更新成目前的條件」（動作在 useViewActions，選單本身在 ViewMenuShell）。
 */
export function ViewMenu({ current, onShowColumns }: ViewMenuProps) {
  const { detail } = useProjectTable();
  const me = useCurrentUser().personId;
  const views = useSavedViews(detail.project.key).data ?? [];
  const planning = usePlanning(detail.project.key);
  const { sites } = useSiteChoices();
  const actions = useViewActions(detail.project.key, detail.blueprint, current);
  const presets = blueprintViewPresets(detail.blueprint, detail.project.myRole);
  // 專案的檢視寫了欄位時，套用也換掉「顯示的欄位」（記在這個瀏覽器，之後照樣可以自己調）；自己存的檢視不帶欄位。
  const apply: typeof actions.apply = (view) => {
    const columns = presets.find((preset) => preset.id === view.id)?.columns ?? null;
    if (columns !== null) onShowColumns(columns);
    actions.apply(view);
  };
  return (
    <ViewMenuShell
      presets={presets}
      views={views}
      currentLayout={current.layout}
      matches={(view) => viewMatches(view, current, detail.blueprint)}
      hasConditions={hasViewConditions(current, detail.blueprint)}
      suggestedName={defaultViewName(current.layout, current.query, { blueprint: detail.blueprint, cycles: planning.isCyclesFailed ? null : planning.cycles, milestones: planning.isMilestonesFailed ? null : planning.milestones, members: detail.members, me, sites })}
      actions={{ ...actions, apply }}
    />
  );
}
