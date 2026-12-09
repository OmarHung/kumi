import { useLingui } from '@lingui/react/macro';
import { useId, type Ref } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useProjects } from '../../api/queries';
import type { BlueprintPreview } from '../../api/types';
import { SelectField } from '../../components/Field/Field';
import { ErrorState } from '../../components/StatusViews/StatusViews';
import type { BlueprintIssue } from '../blueprint-file/blueprintIssues';
import { SourcePreview, isPreviewShown } from './SourcePreview';
import styles from './TemplateField.module.css';

interface CopyFromFieldProps {
  readonly ref: Ref<HTMLButtonElement>;
  readonly value: string;
  readonly preview: UseQueryResult<BlueprintPreview>;
  readonly submitIssues: readonly BlueprintIssue[];
  readonly error: string | undefined;
  readonly onChange: (projectKey: string) => void;
}

/** 起點是複製專案：選一個看得到的專案（封存的也可以，標「已封存」），只複製藍圖的結構，成員、項目、說明都不帶。 */
export function CopyFromField({ ref, value, preview, submitIssues, error, onChange }: CopyFromFieldProps) {
  const { t } = useLingui();
  const previewId = useId();
  const projects = useProjects();
  if (projects.isError) {
    return (
      <ErrorState
        title={t`專案清單載入失敗`}
        error={projects.error}
        onRetry={() => {
          void projects.refetch();
        }}
      />
    );
  }
  return (
    <div className={styles.field}>
      <SelectField
        ref={ref}
        label={t`來源專案`}
        value={value}
        placeholder={projects.isPending ? t`載入中…` : t`選擇專案`}
        options={(projects.data ?? []).map((project) => {
          const { name, key } = project;
          return {
            value: key,
            label: project.archivedAt === null ? t`${name}（${key}）` : t`${name}（${key}）・已封存`,
          };
        })}
        disabled={projects.isPending}
        hint={t`只複製藍圖的結構，不帶成員、項目與說明。`}
        error={error}
        isDescribedByAfterHint
        aria-describedby={isPreviewShown(preview, submitIssues) ? previewId : undefined}
        onChange={onChange}
      />
      <SourcePreview id={previewId} query={preview} subject={t`來源專案的藍圖`} submitIssues={submitIssues} />
    </div>
  );
}
