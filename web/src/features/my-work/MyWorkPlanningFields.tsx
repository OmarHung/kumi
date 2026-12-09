import { useLingui } from '@lingui/react/macro';
import { SelectField } from '../../components/Field/Field';
import type { MyWorkFilters } from '../../domain/myWorkView';
import { cycleOptions, milestoneOptions, planningVisibility } from '../item-table/planningOptions';
import { toolbarFilterProps, type ToolbarFieldProps } from '../item-table/toolbarField';
import { usePlanning } from '../item-table/usePlanning';

interface PlanningFieldProps extends ToolbarFieldProps {
  readonly filters: MyWorkFilters;
  readonly onChange: (next: MyWorkFilters) => void;
}

/**
 * 那個專案的週期與里程碑；沒有選專案時不發請求（週期只有「目前的」「沒有」兩個跨專案的選項，里程碑不畫）。
 * 「現在沒有進行中的週期」這句不放：跨專案時「目前的」由伺服器決定，瀏覽器不知道。
 */
function useProjectPlanning(project: string | null) {
  const planning = usePlanning(project ?? '', project !== null);
  const isEnabled = project !== null;
  return { ...planning, isCyclesPending: isEnabled && planning.isCyclesPending, isMilestonesPending: isEnabled && planning.isMilestonesPending };
}

/** 是否畫「里程碑」：只有選了專案才有，而且那個專案有里程碑、或網址指著它。 */
export function useMilestoneFilterVisible(filters: MyWorkFilters, isEnabled: boolean): boolean {
  const { cycles, milestones } = usePlanning(filters.project ?? '', isEnabled && filters.project !== null);
  return isEnabled && filters.project !== null && planningVisibility({ cycles: cycles.length, milestones: milestones.length }, filters).hasMilestones;
}

/** 週期：一直都在。所有週期、目前的週期、沒有週期；選了專案時再列那個專案的每一個。 */
export function MyWorkCycleField({ filters, onChange, isToolbar }: PlanningFieldProps) {
  const { t } = useLingui();
  const { cycles, isCyclesPending, isCyclesFailed } = useProjectPlanning(filters.project);
  return (
    <SelectField
      {...toolbarFilterProps(isToolbar)}
      label={t`週期`}
      value={filters.cycle ?? ''}
      options={cycleOptions(filters.project === null ? [] : cycles, filters.cycle, { isPending: isCyclesPending, isFailed: isCyclesFailed })}
      onChange={(next) => {
        onChange({ ...filters, cycle: next || null });
      }}
    />
  );
}

/** 里程碑：選了專案才有。所有里程碑、沒有里程碑，再來是那個專案的每一個。 */
export function MyWorkMilestoneField({ filters, onChange, isToolbar }: PlanningFieldProps) {
  const { t } = useLingui();
  const { milestones, isMilestonesPending, isMilestonesFailed } = useProjectPlanning(filters.project);
  return (
    <SelectField
      {...toolbarFilterProps(isToolbar)}
      label={t`里程碑`}
      value={filters.milestone ?? ''}
      options={milestoneOptions(milestones, filters.milestone, { isPending: isMilestonesPending, isFailed: isMilestonesFailed })}
      onChange={(next) => {
        onChange({ ...filters, milestone: next || null });
      }}
    />
  );
}
