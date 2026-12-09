import { useRef, type Ref } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Button } from '../../components/Button/Button';
import { BLUEPRINT_FILE_ACCEPT } from './readBlueprintFile';
import styles from './BlueprintFile.module.css';

interface BlueprintFileControlProps {
  readonly ref?: Ref<HTMLButtonElement>;
  /** 欄位標籤（看得到的字）的 id：這一組用它當名稱，按鈕自己的名稱留著「選擇檔案」。 */
  readonly labelId: string;
  readonly describedBy?: string;
  readonly isInvalid?: boolean;
  readonly fileName: string | null;
  readonly isReading: boolean;
  readonly onFile: (file: File) => void;
}

/**
 * 選藍圖檔：按鈕加檔名；原生的選檔框藏起來，按鈕代按。選過之後按鈕換成「換一個檔案」。
 * 標籤不用 htmlFor 指到按鈕：那樣按鈕的名稱會被標籤蓋掉、唸不出「選擇檔案」。
 */
export function BlueprintFileControl({ ref, labelId, describedBy, isInvalid = false, fileName, isReading, onFile }: BlueprintFileControlProps) {
  const { t } = useLingui();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div role="group" aria-labelledby={labelId} className={styles.picker}>
      <Button
        ref={ref}
        aria-describedby={describedBy}
        aria-invalid={isInvalid || undefined}
        aria-disabled={isReading || undefined}
        onClick={() => {
          if (!isReading) inputRef.current?.click();
        }}
      >
        {isReading ? t`讀取中…` : fileName === null ? t`選擇檔案` : t`換一個檔案`}
      </Button>
      <span className={styles.fileName} data-empty={fileName === null || undefined}>
        {fileName ?? t`還沒選檔案`}
      </span>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={BLUEPRINT_FILE_ACCEPT}
        aria-label={t`藍圖檔的檔案`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // 清掉值：選同一個檔案（改過內容再選一次）也會觸發 change。
          event.target.value = '';
          if (file !== undefined) onFile(file);
        }}
      />
    </div>
  );
}
