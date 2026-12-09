import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { SelectField } from '../../components/Field/Field';
import { CURRENT_CYCLE, currentCycle } from '../../domain/planningFilter';
import { useToday } from '../../lib/useToday';
import { cycleOptions, milestoneOptions, planningVisibility } from './planningOptions';
import { useProjectTable } from './ProjectTableContext';
import { toolbarFilterProps, type ToolbarFieldProps } from './toolbarField';
import { usePlanning } from './usePlanning';

/** 現在沒有進行中的週期時，篩「目前的週期」說的話。篩選的旁邊（浮層）與空白狀態都用它。 */
export const NO_CURRENT_CYCLE_TEXT = msg`現在沒有進行中的週期。`;

interface PlanningFieldProps extends ToolbarFieldProps {
  /** 篩選的值；null 是所有週期（所有里程碑）。 */
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
}

/** 專案裡有沒有週期、里程碑：沒有的那一個不畫（欄位不佔位子）；網址指著它時照畫，才拿得掉。清單讀不到時當成沒有（網址沒指著它就不畫）。 */
export function usePlanningVisibility(cycle: string | null, milestone: string | null) {
  const { detail } = useProjectTable();
  const { cycles, milestones } = usePlanning(detail.project.key);
  return planningVisibility({ cycles: cycles.length, milestones: milestones.length }, { cycle, milestone });
}

/** 週期：所有週期、目前的週期、沒有週期，再來是每一個（依開始日）。選了就換。 */
export function CycleField({ value, onChange, isToolbar }: PlanningFieldProps) {
  const { t } = useLingui();
  const { detail } = useProjectTable();
  const { cycles, isCyclesPending, isCyclesFailed } = usePlanning(detail.project.key);
  const today = useToday();
  const options = cycleOptions(cycles, value, { isPending: isCyclesPending, isFailed: isCyclesFailed });
  const hasNoCurrent = value === CURRENT_CYCLE && !isCyclesPending && !isCyclesFailed && currentCycle(cycles, today) === undefined;
  return (
    <SelectField
      {...toolbarFilterProps(isToolbar)}
      label={t({ message: '週期', context: '篩選：週期' })}
      value={value ?? ''}
      options={options}
      // 工具列上放說明會把列撐高：那裡由空白狀態說（ItemResults），浮層裡的標籤看得到，就在欄位旁邊說。
      hint={hasNoCurrent && isToolbar !== true ? t(NO_CURRENT_CYCLE_TEXT) : undefined}
      onChange={(next) => {
        onChange(next || null);
      }}
    />
  );
}

/** 里程碑：所有里程碑、沒有里程碑，再來是每一個（依到期日）。 */
export function MilestoneField({ value, onChange, isToolbar }: PlanningFieldProps) {
  const { t } = useLingui();
  const { detail } = useProjectTable();
  const { milestones, isMilestonesPending, isMilestonesFailed } = usePlanning(detail.project.key);
  const options = milestoneOptions(milestones, value, { isPending: isMilestonesPending, isFailed: isMilestonesFailed });
  return (
    <SelectField
      {...toolbarFilterProps(isToolbar)}
      label={t`里程碑`}
      value={value ?? ''}
      options={options}
      onChange={(next) => {
        onChange(next || null);
      }}
    />
  );
}
