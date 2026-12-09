import { useLingui } from '@lingui/react/macro';
import { useId, type Ref } from 'react';
import { FieldErrorText, FieldHintText, FieldShell, TextField, fieldControlClassName } from '../../components/Field/Field';
import { preventComposingSubmit } from '../../lib/keyboard';
import type { FieldErrors } from '../../lib/formErrors';
import styles from './ProjectIdentityFields.module.css';
import { projectKeyHint, PROJECT_KEY_MAX_LENGTH, type ProjectField } from './projectForm';

interface ProjectIdentityFieldsProps {
  readonly keyRef: Ref<HTMLInputElement>;
  readonly nameRef: Ref<HTMLInputElement>;
  readonly projectKey: string;
  readonly name: string;
  readonly errors: FieldErrors<ProjectField>;
  readonly onChange: (field: 'key' | 'name', value: string) => void;
}

interface ProjectKeyFieldProps {
  readonly inputRef: Ref<HTMLInputElement>;
  readonly value: string;
  readonly error: string | undefined;
  /** 說明與錯誤畫在兩欄下面（呼叫端），這裡只負責把它們接在輸入框的 aria-describedby 上。 */
  readonly hintId: string;
  readonly errorId: string;
  readonly onChange: (value: string) => void;
}

/** 代號輸入框：一律轉成大寫（格式只接受大寫）；自己畫控制項，錯誤與說明不放在窄欄裡。 */
function ProjectKeyField({ inputRef, value, error, hintId, errorId, onChange }: ProjectKeyFieldProps) {
  const { t } = useLingui();
  return (
    <FieldShell label={t`代號`} describedBy={error === undefined ? hintId : `${hintId} ${errorId}`}>
      {(control) => (
        <input
          ref={inputRef}
          id={control.id}
          className={fieldControlClassName('input', error !== undefined)}
          value={value}
          maxLength={PROJECT_KEY_MAX_LENGTH}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={control.describedBy}
          aria-invalid={error === undefined ? undefined : true}
          onKeyDown={preventComposingSubmit}
          onChange={(event) => {
            onChange(event.target.value.toUpperCase());
          }}
        />
      )}
    </FieldShell>
  );
}

/**
 * 專案的代號與名稱，並排一列（對話框在 900 高的畫面上「建立」不能要捲動，三種起點的預覽又很高：省下一整列）。
 * 代號一律轉成大寫：格式只接受大寫，不必讓使用者自己切換。代號的說明很長、錯誤訊息（例如代號已被使用）也長，
 * 都放在兩欄下面整列、用 aria-describedby 接在代號上：留在 10rem 的窄欄裡會折成好幾行，把「建立」往下推。
 */
export function ProjectIdentityFields({
  keyRef,
  nameRef,
  projectKey,
  name,
  errors,
  onChange,
}: ProjectIdentityFieldsProps) {
  const { t } = useLingui();
  const hintId = useId();
  const errorId = useId();
  const keyError = errors.key;
  return (
    <div className={styles.row}>
      <ProjectKeyField
        inputRef={keyRef}
        value={projectKey}
        error={keyError}
        hintId={hintId}
        errorId={errorId}
        onChange={(value) => {
          onChange('key', value);
        }}
      />
      <TextField
        ref={nameRef}
        label={t`名稱`}
        value={name}
        autoComplete="off"
        error={errors.name}
        onChange={(event) => {
          onChange('name', event.target.value);
        }}
      />
      {keyError !== undefined && (
        <div className={styles.fullRow}>
          <FieldErrorText id={errorId}>{keyError}</FieldErrorText>
        </div>
      )}
      <div className={styles.fullRow}>
        <FieldHintText id={hintId}>{projectKeyHint()}</FieldHintText>
      </div>
    </div>
  );
}
