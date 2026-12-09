import { useLingui } from '@lingui/react/macro';
import type { SubmitEvent } from 'react';
import { useTemplates } from '../../api/queries';
import { Dialog, DialogFormActions } from '../../components/Dialog/Dialog';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { DescriptionFormatField, useDescriptionFormat } from './DescriptionFormatField';
import { ExamplesField } from './ExamplesField';
import { ProjectIdentityFields } from './ProjectIdentityFields';
import { StartFields } from './StartFields';
import { useNewProjectForm } from './useNewProjectForm';
import styles from './NewProjectDialog.module.css';

interface NewProjectDialogProps {
  readonly onClose: () => void;
}

interface FormBodyProps {
  readonly form: ReturnType<typeof useNewProjectForm>;
  readonly templates: ReturnType<typeof useTemplates>;
  readonly format: ReturnType<typeof useDescriptionFormat>;
  readonly onCancel: () => void;
}

function NewProjectFormBody({ form, templates, format, onCancel }: FormBodyProps) {
  const { t } = useLingui();
  const { create, source, examples } = form;
  const { keyRef, nameRef, templateRef, fileRef, copyRef, descriptionRef } = create;
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        form.submit();
      }}
    >
      <FormAlert message={create.formError} />
      <ProjectIdentityFields
        keyRef={keyRef} nameRef={nameRef}
        projectKey={form.draft.key}
        name={form.draft.name}
        errors={create.fieldErrors}
        onChange={form.update}
      />
      <StartFields
        kind={form.kind}
        onKindChange={form.changeKind}
        templates={templates}
        template={form.template}
        onTemplateChange={(value) => { form.update('template', value); }}
        source={source}
        issues={create.issues}
        errors={create.fieldErrors}
        templateRef={templateRef}
        fileRef={fileRef}
        copyRef={copyRef}
      />
      {form.kind === 'template' && <ExamplesField {...examples} onChange={examples.setIsChecked} />}
      <DescriptionFormatField
        ref={descriptionRef}
        format={format}
        error={create.fieldErrors.description}
        onChosen={() => { create.clearError('description'); }}
      />
      <DialogFormActions
        submitLabel={t`建立`} pendingLabel={t`建立中…`}
        isPending={create.isPending}
        // 說明格式還在讀的時候先不送：送出去才知道預設是哪一份就來不及了。
        canSubmit={templates.isSuccess && !format.templates.isPending}
        onCancel={onCancel}
      />
    </form>
  );
}

/**
 * 組織的擁有者或管理員開新專案：代號、名稱、起點（模板、藍圖檔或複製既有的專案，附預覽）、範例（只有模板）、專案說明的格式。
 * 成功後直接進到那個專案。
 */
export function NewProjectDialog({ onClose }: NewProjectDialogProps) {
  const { t } = useLingui();
  const templates = useTemplates();
  const format = useDescriptionFormat();
  const form = useNewProjectForm(templates, format);
  // 送出中不讓 Esc 或「取消」關掉，結果才不會沒人看到。
  const close = form.create.isPending ? () => undefined : onClose;
  return (
    <Dialog title={t`新增專案`} description={t`你會成為這個專案的管理員。`} onClose={close}>
      <NewProjectFormBody form={form} templates={templates} format={format} onCancel={close} />
    </Dialog>
  );
}
