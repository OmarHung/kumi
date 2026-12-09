import { t } from '@lingui/core/macro';
import type { Cycle, Milestone } from '../../../api/planning';
import type { Item } from '../../../api/types';
import {
  deletedCycleText,
  deletedMilestoneText,
  displayCycleName,
  displayMilestoneName,
  unknownCycleText,
  unknownMilestoneText,
} from '../../../domain/planningFilter';
import { EmptyValue } from '../../work-items/ItemCells';
import { useProjectTable } from '../ProjectTableContext';
import { usePlanning } from '../usePlanning';
import { EditableCell, type FieldEditSpec } from './EditableCell';
import { SelectEditor, type SelectOption } from './editors';
import { patchCommand, UNCHANGED } from './useItemCommand';

/** 清單還沒載入時的字：不把還沒載入的當成已刪除。清單讀不到時用中性的說法（某個週期），不說成已刪除。 */
const LOADING_TEXT = '…';

function planningOptions(
  rows: readonly { readonly id: string; readonly name: string }[],
  emptyLabel: string,
  currentId: string | null,
  deletedLabel: string,
): SelectOption[] {
  // 項目指著已經查不到的：接在最後，選單選得到、不會看起來像沒有；選回它就是沒改，不會送出。
  const isMissing = currentId !== null && !rows.some((row) => row.id === currentId);
  return [
    { value: '', label: emptyLabel },
    ...rows.map((row) => ({ value: row.id, label: row.name })),
    ...(isMissing ? [{ value: currentId, label: deletedLabel }] : []),
  ];
}

/** missingLabel：項目指著清單裡沒有的週期時選單最後那一項；清單讀不到時是中性的說法，不說已刪除。 */
export function cycleSpec(item: Item, cycles: readonly Cycle[], missingLabel = deletedCycleText()): FieldEditSpec<string> {
  const current = item.cycleId ?? '';
  return {
    label: t`週期`,
    errorPaths: ['cycle', 'cycleId'],
    initialDraft: () => current,
    toCommand: (draft) => (draft === current ? UNCHANGED : patchCommand({ cycleId: draft || null })),
    renderEditor: (api) => <SelectEditor api={api} options={planningOptions(cycles, t`沒有週期`, item.cycleId, missingLabel)} />,
  };
}

export function milestoneSpec(item: Item, milestones: readonly Milestone[], missingLabel = deletedMilestoneText()): FieldEditSpec<string> {
  const current = item.milestoneId ?? '';
  return {
    label: t`里程碑`,
    errorPaths: ['milestone', 'milestoneId'],
    initialDraft: () => current,
    toCommand: (draft) => (draft === current ? UNCHANGED : patchCommand({ milestoneId: draft || null })),
    renderEditor: (api) => (
      <SelectEditor api={api} options={planningOptions(milestones, t`沒有里程碑`, item.milestoneId, missingLabel)} />
    ),
  };
}

export function CycleCell({ item }: { readonly item: Item }) {
  const { can } = useProjectTable();
  const { cycles, isCyclesPending, isCyclesFailed } = usePlanning(item.projectKey);
  const text = item.cycleId === null ? '' : isCyclesPending ? LOADING_TEXT : displayCycleName(item.cycleId, isCyclesFailed ? null : cycles);
  return (
    <EditableCell item={item} text={text} canEdit={can.update} {...cycleSpec(item, cycles, isCyclesFailed ? unknownCycleText() : deletedCycleText())}>
      {text === '' ? <EmptyValue label={t`沒有週期`} /> : text}
    </EditableCell>
  );
}

export function MilestoneCell({ item }: { readonly item: Item }) {
  const { can } = useProjectTable();
  const { milestones, isMilestonesPending, isMilestonesFailed } = usePlanning(item.projectKey);
  const text =
    item.milestoneId === null ? '' : isMilestonesPending ? LOADING_TEXT : displayMilestoneName(item.milestoneId, isMilestonesFailed ? null : milestones);
  return (
    <EditableCell
      item={item}
      text={text}
      canEdit={can.update}
      {...milestoneSpec(item, milestones, isMilestonesFailed ? unknownMilestoneText() : deletedMilestoneText())}
    >
      {text === '' ? <EmptyValue label={t`沒有里程碑`} /> : text}
    </EditableCell>
  );
}
