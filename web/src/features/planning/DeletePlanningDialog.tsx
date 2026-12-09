import { useLingui } from '@lingui/react/macro';
import { errorMessage } from '../../api/http';
import { ConfirmDialog } from '../../components/Dialog/ConfirmDialog';

interface DeletePlanningDialogProps {
  readonly name: string;
  /** 週期或里程碑：說明後果時用。 */
  readonly kind: 'cycle' | 'milestone';
  /** 這個週期（里程碑）現在有幾個項目（進度的 total）：刪除前讓人知道影響多大。 */
  readonly itemCount: number;
  readonly isPending: boolean;
  readonly error: unknown;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** 刪除前確認：說明項目不會被刪除，只是變成沒有週期（里程碑）；失敗的原因留在對話框裡。 */
export function DeletePlanningDialog({ name, kind, itemCount, isPending, error, onConfirm, onClose }: DeletePlanningDialogProps) {
  const { t } = useLingui();
  return (
    <ConfirmDialog
      title={t`刪除「${name}」？`}
      description={
        kind === 'cycle'
          ? t`這個週期有 ${itemCount} 個項目。項目不會被刪除，只會變成沒有週期。`
          : t`這個里程碑有 ${itemCount} 個項目。項目不會被刪除，只會變成沒有里程碑。`
      }
      confirmLabel={t`刪除`}
      pendingLabel={t`刪除中…`}
      tone="danger"
      isPending={isPending}
      keepsFocusWhilePending
      error={error === null || error === undefined ? null : errorMessage(error)}
      onConfirm={onConfirm}
      onCancel={onClose}
    />
  );
}
