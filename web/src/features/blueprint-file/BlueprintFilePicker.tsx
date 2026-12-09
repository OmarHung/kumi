import type { Ref } from 'react';
import { useLingui } from '@lingui/react/macro';
import { FieldShell, fieldLabelClassName } from '../../components/Field/Field';
import { BlueprintFileControl } from './BlueprintFileControl';
import type { useBlueprintFile } from './useBlueprintFile';

interface BlueprintFilePickerProps {
  readonly ref: Ref<HTMLButtonElement>;
  readonly file: ReturnType<typeof useBlueprintFile>;
  readonly hint: string;
  /** 欄位自己的說明與錯誤之外還要連上的元素（預覽）。 */
  readonly describedBy?: string;
  readonly error: string | undefined;
}

/**
 * 「藍圖檔」欄位：看得到的標籤、說明與錯誤，加上選檔的按鈕與檔名（新增專案與匯入既有專案共用）。
 * 標籤不指到按鈕：那樣按鈕的名稱會被標籤蓋掉，唸不出「選擇檔案」；改成整組的名稱（BlueprintFileControl）。
 */
export function BlueprintFilePicker({ ref, file, hint, describedBy, error }: BlueprintFilePickerProps) {
  const { t } = useLingui();
  return (
    <FieldShell label={t`藍圖檔`} hasOwnLabel hint={hint} error={error} describedBy={describedBy}>
      {(control) => (
        <>
          <span id={`${control.id}-label`} className={fieldLabelClassName()}>{t`藍圖檔`}</span>
          <BlueprintFileControl
            ref={ref}
            labelId={`${control.id}-label`}
            describedBy={control.describedBy}
            isInvalid={error !== undefined}
            fileName={file.loaded?.name ?? null}
            isReading={file.isReading}
            onFile={(chosen) => {
              void file.accept(chosen);
            }}
          />
        </>
      )}
    </FieldShell>
  );
}
