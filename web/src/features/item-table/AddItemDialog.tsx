import { useLingui } from '@lingui/react/macro';
import { Button } from '../../components/Button/Button';
import { Dialog, DialogActions } from '../../components/Dialog/Dialog';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import type { ItemFilters } from '../../domain/itemFilters';
import { CreatedStatus } from './CreatedStatus';
import { QuickAddFields } from './QuickAddItem';
import { useQuickAdd, type QuickAddState } from './useQuickAdd';
import styles from './QuickAddItem.module.css';

interface AddItemDialogProps {
  readonly filters: ItemFilters;
  readonly state: QuickAddState;
  /** 不是從表格開的（看板、行事曆、時間軸）：新增之後重新讀這個專案的項目清單。 */
  readonly refetchesAll?: boolean;
}

/**
 * 窄螢幕的新增：和表格上方那一列同一套欄位與送出（useQuickAdd → useCreateItem），只是放在對話框裡、標籤看得到。
 * 新增之後對話框留著（標題清空、焦點在標題框），可以接著加；「關閉」或 Esc 關上，焦點回到「新增項目」。
 * 開著沒有與打到一半的內容放在 QuickAddState（不隨寬窄換掉）：視窗變寬時對話框照樣開著，內容還在。
 */
export function AddItemDialog({ filters, state, refetchesAll = false }: AddItemDialogProps) {
  const { t } = useLingui();
  const quickAdd = useQuickAdd(filters, state, { refetchesAll });
  const { create } = quickAdd;
  const close = () => {
    if (!create.isPending) state.setIsDialogOpen(false);
  };
  return (
    <Dialog title={t`新增項目`} onClose={close}>
      <form className={styles.dialogForm} aria-label={t`新增項目`} noValidate onSubmit={quickAdd.handleSubmit}>
        <FormAlert message={create.formError} />
        <QuickAddFields quickAdd={quickAdd} placeholder={t`輸入標題後按 Enter`} />
        <CreatedStatus created={create.created} className={styles.status} />
        <DialogActions>
          <Button onClick={close} disabled={create.isPending}>
            {t({ message: '關閉', context: '對話框的按鈕' })}
          </Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            {create.isPending ? t`新增中…` : t`新增`}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
