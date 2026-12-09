import { useLingui } from '@lingui/react/macro';
import { useState, type SubmitEvent } from 'react';
import { Dialog, DialogFormActions } from '../../components/Dialog/Dialog';
import { SelectField, TextField } from '../../components/Field/Field';
import { viewKeyError } from '../../domain/settingsChecks';
import { keyHint, nameError } from '../../domain/settingsNames';
import { suggestKey } from '../../domain/settingsValidation';
import { addView } from '../../domain/settingsViews';
import { useSettingsDialog, useSettingsEditor } from './SettingsContext';
import { LAYOUT_OPTIONS } from './viewOptions';
import styles from './Settings.module.css';

interface ViewForm {
  readonly name: string;
  /** null 表示還沒自己改過 key，跟著名稱給建議值。 */
  readonly key: string | null;
  readonly type: 'table' | 'board';
}

interface FormErrors {
  readonly name?: string;
  readonly key?: string;
}

/** 新增檢視：名稱、key、版面。加進草稿（還沒送出），條件在那一列上接著設。 */
export function AddViewDialog({ onClose }: { readonly onClose: () => void }) {
  const { t } = useLingui();
  const editor = useSettingsEditor();
  useSettingsDialog();
  const [form, setForm] = useState<ViewForm>({ name: '', key: null, type: 'table' });
  const [errors, setErrors] = useState<FormErrors>({});
  const taken = new Set([...(editor.base.views ?? []), ...editor.draft.views].map((view) => view.key));
  const key = form.key ?? suggestKey(form.name, 'view', taken);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = { name: nameError(form.name), key: viewKeyError(editor.base, editor.draft, key) };
    setErrors(next);
    if (next.name !== undefined || next.key !== undefined) return;
    editor.update((draft) => addView(draft, { key, name: form.name.trim(), type: form.type }));
    onClose();
  }

  return (
    <Dialog title={t`新增檢視`} description={t`加進專案頁「檢視」選單裡專案的那一組，成員都看得到。篩選與排序加入之後在那一列上設。`} onClose={onClose}>
      <form className={styles.dialogForm} noValidate onSubmit={handleSubmit}>
        <TextField label={t`名稱`} value={form.name} error={errors.name} onChange={(event) => { setForm({ ...form, name: event.target.value }); }} />
        <TextField label="key" hint={keyHint()} value={key} error={errors.key} onChange={(event) => { setForm({ ...form, key: event.target.value }); }} />
        <SelectField label={t`版面`} value={form.type} options={LAYOUT_OPTIONS} onChange={(type) => { setForm({ ...form, type: type === 'board' ? 'board' : 'table' }); }} />
        <DialogFormActions submitLabel={t`加入`} pendingLabel={t`加入`} isPending={false} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
