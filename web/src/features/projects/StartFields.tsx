import { useLingui } from '@lingui/react/macro';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Ref } from 'react';
import type { Template } from '../../api/types';
import { SegmentedControl } from '../../components/SegmentedControl/SegmentedControl';
import type { BlueprintIssue } from '../blueprint-file/blueprintIssues';
import type { useProjectSource } from './useProjectSource';
import { BlueprintFileField } from './BlueprintFileField';
import { CopyFromField } from './CopyFromField';
import { sourceOptions, type ProjectSource } from './projectSource';
import { TemplateField } from './TemplateField';
import type { FieldErrors } from '../../lib/formErrors';
import type { ProjectField } from './projectForm';

interface StartFieldsProps {
  readonly kind: ProjectSource;
  readonly onKindChange: (kind: ProjectSource) => void;
  readonly templates: UseQueryResult<readonly Template[]>;
  readonly template: string;
  readonly onTemplateChange: (templateKey: string) => void;
  readonly source: ReturnType<typeof useProjectSource>;
  readonly issues: readonly BlueprintIssue[];
  readonly errors: FieldErrors<ProjectField>;
  readonly templateRef: Ref<HTMLButtonElement>;
  readonly fileRef: Ref<HTMLButtonElement>;
  readonly copyRef: Ref<HTMLButtonElement>;
}

/**
 * 「起點」：模板、藍圖檔、複製專案三選一，下面接著各自的欄位與預覽。來源本身的錯誤（沒給、給了兩個以上）
 * 沒有自己的欄位，顯示在目前選的那一個上。
 */
export function StartFields({
  kind,
  onKindChange,
  templates,
  template,
  onTemplateChange,
  source,
  issues,
  errors,
  templateRef,
  fileRef,
  copyRef,
}: StartFieldsProps) {
  const { t } = useLingui();
  return (
    <>
      <SegmentedControl label={t`起點`} options={sourceOptions()} value={kind} onChange={onKindChange} />
      {kind === 'template' && (
        <TemplateField ref={templateRef} templates={templates} value={template} error={errors.template ?? errors.source} onChange={onTemplateChange} />
      )}
      {kind === 'blueprint' && <BlueprintFileField ref={fileRef} file={source.file} preview={source.preview} submitIssues={issues} error={errors.source} />}
      {kind === 'copy' && (
        <CopyFromField
          ref={copyRef}
          value={source.choice.copyFrom}
          preview={source.preview}
          submitIssues={issues}
          error={errors.copyFrom ?? errors.source}
          onChange={source.setCopyFrom}
        />
      )}
    </>
  );
}
