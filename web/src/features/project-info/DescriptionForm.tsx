import { useRef, useState, type SubmitEvent } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Button } from '../../components/Button/Button';
// 和項目的說明同一個上限（後端 ProjectDescriptionRules.MaxTextLength）。
import { MAX_DESCRIPTION_LENGTH } from '../item-table/cells/drafts';
import { RichTextEditor, submitShortcut } from '../rich-text/RichTextEditor';
import type { RichTextEditorHandle } from '../rich-text/types';
import { RestoredDraftNotice } from '../item-page/RestoredDraftNotice';
import { DescriptionConflictNotice } from '../item-page/DescriptionConflictNotice';
import type { DescriptionEditor } from './useDescriptionEditor';
import { cx } from '../../lib/cx';
import fill from './editorFill.module.css';
import styles from './ProjectInfo.module.css';

const DESCRIPTION_ROWS = 18;

function noop() {
  // conflict 的提示沒有「繼續編輯」。
}

/** 別人先改了說明：寫的字還在編輯器裡、草稿留著，由使用者選「看新的內容」或「用我的版本覆蓋」。 */
function ConflictNotice({ editor, thenFocus }: { readonly editor: DescriptionEditor; readonly thenFocus: (action: () => unknown) => () => void }) {
  const { t } = useLingui();
  return (
    <DescriptionConflictNotice
      conflict="conflict"
      subject={t`這份說明`}
      isBusy={editor.isSaving || editor.isResolving}
      onReload={thenFocus(editor.reload)}
      onKeepEditing={noop}
      onOverwrite={thenFocus(editor.overwrite)}
    />
  );
}

function FormActions({ editor }: { readonly editor: DescriptionEditor }) {
  const { t } = useLingui();
  return (
    <div className={styles.actions}>
      <Button size="sm" disabled={editor.isSaving} onClick={editor.cancel}>
        {t`取消`}
      </Button>
      <Button size="sm" variant="primary" type="submit" disabled={editor.isSaving}>
        {editor.isSaving ? t`儲存中…` : t`儲存`}
      </Button>
    </div>
  );
}

interface DescriptionFormProps {
  readonly editor: DescriptionEditor;
  readonly draft: string;
}

/** 編輯中：編輯器、固定的提醒、儲存與取消。沒有圖片與提及（專案與網站的說明沒有附件，也不通知人）。 */
export function DescriptionForm({ editor, draft }: DescriptionFormProps) {
  const { t } = useLingui();
  const shortcut = submitShortcut();
  const editorRef = useRef<RichTextEditorHandle>(null);
  // 還原時就在編輯中：掛上時不搶焦點；自己按「編輯」「開始寫」才搶。
  const [shouldAutoFocus] = useState(!editor.isRestored);

  // 從「儲存」送出時先把焦點放回編輯器：儲存中按鈕會停用，有焦點的按鈕一停用，瀏覽器就把焦點丟回頁面本體。
  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    editorRef.current?.focus();
    editor.save();
  }

  // 按下去的按鈕跟著提示一起不見：焦點先放到編輯器。
  const thenFocus = (action: () => unknown) => () => {
    editorRef.current?.focus();
    void action();
  };

  function discard() {
    // 「捨棄」跟著提示一起不見：焦點先放到編輯器。
    editorRef.current?.focus();
    editor.discard();
  }

  return (
    <form className={cx(styles.form, fill.fill)} aria-busy={editor.isSaving} onSubmit={handleSubmit}>
      {editor.isConflict && <ConflictNotice editor={editor} thenFocus={thenFocus} />}
      {/* 衝突的提示已經說了別人改過、給了兩個選擇：還原的提示收掉，不重複也不互相矛盾。 */}
      {editor.isRestored && !editor.isConflict && <RestoredDraftNotice target={t`還沒儲存的說明`} outdated={editor.outdated} onDiscard={discard} />}
      <RichTextEditor
        ref={editorRef}
        label={t`說明`}
        isLabelHidden
        value={draft}
        onChange={editor.change}
        maxLength={MAX_DESCRIPTION_LENGTH}
        rows={DESCRIPTION_ROWS}
        fillsViewport
        hasAttachments={false}
        hint={t`${shortcut} 儲存，Esc 取消`}
        onSubmit={editor.save}
        onCancel={editor.cancel}
        isBusy={editor.isSaving}
        error={editor.error}
        autoFocus={shouldAutoFocus}
      />
      <p className={styles.reminder}>{t`不要貼密碼或金鑰，寫密碼管理器裡的項目名稱就好。`}</p>
      <FormActions editor={editor} />
    </form>
  );
}
