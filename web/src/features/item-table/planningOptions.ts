import { t } from '@lingui/core/macro';
import type { Cycle, Milestone } from '../../api/planning';
import type { SelectOption } from '../../components/Select/Select';
import {
  CURRENT_CYCLE,
  deletedCycleText,
  deletedMilestoneText,
  NO_PLANNING,
  unknownCycleText,
  unknownMilestoneText,
} from '../../domain/planningFilter';

/**
 * 週期、里程碑篩選的選項與「畫不畫」的判斷：專案頁（PlanningFilterFields）與「我的工作」
 * （features/my-work/MyWorkPlanningFields）共用，不依賴任何 context。
 */

interface ListStatus {
  readonly isPending: boolean;
  readonly isFailed: boolean;
}

function withMissing(options: readonly SelectOption[], value: string | null, missingLabel: string): readonly SelectOption[] {
  // 網址或檢視指到已經刪除的：選單上要看得到、也選得回「所有…」。
  return value === null || options.some((option) => option.value === value) ? options : [...options, { value, label: missingLabel }];
}

/** 週期：所有週期、目前的週期、沒有週期，再來是每一個（依開始日）。清單還沒讀完時不補「已刪除」；讀不到時補中性的說法。 */
export function cycleOptions(cycles: readonly Cycle[], value: string | null, { isPending, isFailed }: ListStatus): readonly SelectOption[] {
  return withMissing(
    [
      { value: '', label: t`所有週期` },
      { value: CURRENT_CYCLE, label: t`目前的週期` },
      { value: NO_PLANNING, label: t`沒有週期` },
      ...cycles.map((cycle) => ({ value: cycle.id, label: cycle.name })),
    ],
    isPending ? null : value,
    isFailed ? unknownCycleText() : deletedCycleText(),
  );
}

/** 里程碑：所有里程碑、沒有里程碑，再來是每一個（依到期日）。 */
export function milestoneOptions(milestones: readonly Milestone[], value: string | null, { isPending, isFailed }: ListStatus): readonly SelectOption[] {
  return withMissing(
    [
      { value: '', label: t`所有里程碑` },
      { value: NO_PLANNING, label: t`沒有里程碑` },
      ...milestones.map((milestone) => ({ value: milestone.id, label: milestone.name })),
    ],
    isPending ? null : value,
    isFailed ? unknownMilestoneText() : deletedMilestoneText(),
  );
}

/** 專案裡有沒有週期、里程碑：沒有的那一個不畫（欄位不佔位子）；網址指著它時照畫，才拿得掉。 */
export function planningVisibility(
  counts: { readonly cycles: number; readonly milestones: number },
  filter: { readonly cycle: string | null; readonly milestone: string | null },
) {
  return { hasCycles: counts.cycles > 0 || filter.cycle !== null, hasMilestones: counts.milestones > 0 || filter.milestone !== null };
}
