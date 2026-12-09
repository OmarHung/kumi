import { useLingui } from '@lingui/react/macro';
import { useId, type Ref } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { BlueprintPreview } from '../../api/types';
import { BlueprintFilePicker } from '../blueprint-file/BlueprintFilePicker';
import type { BlueprintIssue } from '../blueprint-file/blueprintIssues';
import type { useBlueprintFile } from '../blueprint-file/useBlueprintFile';
import { SourcePreview, isPreviewShown } from './SourcePreview';
import styles from './TemplateField.module.css';

interface BlueprintFileFieldProps {
  readonly ref: Ref<HTMLButtonElement>;
  readonly file: ReturnType<typeof useBlueprintFile>;
  readonly preview: UseQueryResult<BlueprintPreview>;
  readonly submitIssues: readonly BlueprintIssue[];
  readonly error: string | undefined;
}

/** 起點是藍圖檔：選檔、讀成文字、問伺服器預覽；檔案有問題時逐條列在下面。 */
export function BlueprintFileField({ ref, file, preview, submitIssues, error }: BlueprintFileFieldProps) {
  const { t } = useLingui();
  const previewId = useId();
  return (
    <div className={styles.field}>
      <BlueprintFilePicker
        ref={ref}
        file={file}
        hint={t`接受 .yaml、.yml、.json，匯出的藍圖檔也可以。`}
        describedBy={isPreviewShown(preview, submitIssues) ? previewId : undefined}
        error={file.problem ?? error}
      />
      <SourcePreview id={previewId} query={preview} subject={t`藍圖檔`} submitIssues={submitIssues} />
    </div>
  );
}
