import { useLingui } from '@lingui/react/macro';
import { useRef } from 'react';
import { Dialog, DialogFormActions } from '../../components/Dialog/Dialog';
import { TextField } from '../../components/Field/Field';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { Notice } from '../../components/Notice/Notice';
import { BlueprintFilePicker } from '../blueprint-file/BlueprintFilePicker';
import { BlueprintIssueList } from '../blueprint-file/BlueprintIssueList';
import { useImportForm } from './useImportForm';
import { SUMMARY_MAX_LENGTH } from '../../domain/settingsValidation';
import styles from '../blueprint-file/BlueprintFile.module.css';

interface ImportBlueprintDialogProps {
  readonly projectKey: string;
  /** 設定頁草稿裡還沒送出的修改有幾項；不是 0 時，送出前要說清楚這些不會一起送、離開時會被捨棄。 */
  readonly unsentChangeCount: number;
  /** 變更集送出成功（帶編號）：設定頁放行離開提醒、導到那份變更集；對話框跟著關上，不留著可以再按一次的送出鈕。 */
  readonly onImported: (changeSetNumber: number) => void;
  readonly onClose: () => void;
}

/**
 * 從藍圖檔匯入既有的專案：選檔、可以寫一句摘要，送出就是一份以專案目前的版本為基準的變更集，
 * 之後到預覽頁看差異與影響、核准才套用。檔案裡的專案代號與名稱不會用到（匯入只換結構）。
 * 檔案有問題時（422 changeset.invalid）逐條列在對話框裡；選了別的檔案就清掉。
 */
export function ImportBlueprintDialog({ projectKey, unsentChangeCount, onImported, onClose }: ImportBlueprintDialogProps) {
  const { t } = useLingui();
  const fileRef = useRef<HTMLButtonElement>(null);
  const form = useImportForm(projectKey, fileRef, (changeSetNumber) => {
    onImported(changeSetNumber);
    onClose();
  });
  const { file, issues, formError } = form;
  const hasUnsent = unsentChangeCount > 0;

  // 送出中不讓 Esc 或「取消」關掉，結果才不會沒人看到。
  const close = form.isPending ? () => undefined : onClose;
  return (
    <Dialog
      title={t`從藍圖檔匯入`}
      description={t`讓這個專案變成檔案裡藍圖的樣子。會先送出一份變更集，預覽差異與影響、核准之後才套用。`}
      onClose={close}
    >
      <form className={styles.form} noValidate onSubmit={form.submit}>
        {hasUnsent && (
          <Notice tone="warning" role="none" title={t`設定頁還有沒送出的修改`}>
            {t`匯入以專案目前的版本為基準，只換結構。設定頁上還沒送出的 ${unsentChangeCount} 項修改不會一起送出，離開時會被捨棄。`}
          </Notice>
        )}
        {formError !== null && <FormAlert message={formError} />}
        <BlueprintFilePicker ref={fileRef} file={file} hint={t`接受 .yaml、.yml、.json；檔案裡的專案代號與名稱不會用到。`} error={form.fileError} />
        {issues.length > 0 && <BlueprintIssueList issues={issues} subject={t`藍圖檔`} />}
        <TextField
          label={t`摘要（選填）`}
          value={form.summary}
          maxLength={SUMMARY_MAX_LENGTH}
          error={form.summaryError}
          autoComplete="off"
          hint={t`寫在變更集上，核准的人看得到。沒寫就用檔案裡的摘要，再沒有是「從藍圖檔匯入」。`}
          onChange={(event) => {
            form.setSummary(event.target.value);
          }}
        />
        <DialogFormActions submitLabel={hasUnsent ? t`捨棄修改並送出` : t`送出變更集`} isDestructive={hasUnsent} pendingLabel={t`送出中…`} isPending={form.isPending} onCancel={close} />
      </form>
    </Dialog>
  );
}
