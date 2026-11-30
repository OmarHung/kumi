import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type RefObject } from 'react';
import { useNavigate } from 'react-router';
import { createProject } from '../../api/projects';
import { queryKeys } from '../../api/queryKeys';
import type { NewProjectRequest } from '../../api/types';
import {
  firstInvalidField,
  hasErrors,
  mapApiErrorToFields,
  type FieldErrors,
} from '../../lib/formErrors';
import { splitBlueprintIssues, type BlueprintIssue } from '../blueprint-file/blueprintIssues';
import { PROJECT_ERROR_MAPPING, PROJECT_FIELDS, validateProject, validateSource, type ProjectField } from './projectForm';
import type { ProjectSource } from './projectSource';

type FieldRefs = Readonly<Record<ProjectField, RefObject<HTMLElement | null>>>;

function focusFirstInvalid(refs: FieldRefs, errors: FieldErrors<ProjectField>): void {
  const field = firstInvalidField(PROJECT_FIELDS, errors);
  if (field !== undefined) {
    refs[field].current?.focus();
  }
}

const NO_ERRORS: FieldErrors<ProjectField> = {};

/** 失敗分成藍圖檔的問題（逐條列出）與其餘的（欄位、表單上方）；藍圖檔的問題之外沒有別的時，欄位與表單上方都是空的。 */
function mapCreateError(error: unknown) {
  const split = splitBlueprintIssues(error);
  const mapped = split.rest === null ? { fieldErrors: NO_ERRORS, formError: null } : mapApiErrorToFields(split.rest, PROJECT_ERROR_MAPPING);
  return { issues: split.issues, mapped };
}

function validateNewProject(kind: ProjectSource, request: NewProjectRequest): FieldErrors<ProjectField> {
  return { ...validateProject(request), ...validateSource(kind, request.blueprint !== undefined, request.copyFrom ?? '') };
}

function useFieldRefs(kind: ProjectSource) {
  const keyRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const templateRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLButtonElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const descriptionRef = useRef<HTMLButtonElement>(null);
  const activeSourceRef = kind === 'template' ? templateRef : kind === 'blueprint' ? fileRef : copyRef;
  const refs: FieldRefs = { key: keyRef, name: nameRef, source: activeSourceRef, template: templateRef, copyFrom: copyRef, description: descriptionRef };
  return { refs, keyRef, nameRef, templateRef, fileRef, copyRef, descriptionRef };
}

/**
 * 送出新專案：先在前端檢查（代號、名稱、來源有沒有選），再送；失敗時分成三份——欄位的錯誤、藍圖檔的問題（逐條列出）、
 * 對不到欄位的訊息（表單上方）。source 的錯誤（沒給、給了兩個以上）沒有自己的欄位，落在目前選的那個來源上。
 */
function useCreateMutation(onError: (error: unknown) => void) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (request: NewProjectRequest) => createProject(request),
    onSuccess: async (project) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects });
      void queryClient.invalidateQueries({ queryKey: queryKeys.overviews });
      await navigate(`/projects/${encodeURIComponent(project.key)}`);
    },
    onError,
  });
}

export function useCreateProject(kind: ProjectSource) {
  const { refs, ...fieldRefs } = useFieldRefs(kind);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<ProjectField>>(NO_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [issues, setIssues] = useState<readonly BlueprintIssue[]>([]);
  const mutation = useCreateMutation((error) => {
    const { issues: fileIssues, mapped } = mapCreateError(error);
    setIssues(fileIssues);
    setFieldErrors(mapped.fieldErrors);
    setFormError(mapped.formError);
    focusFirstInvalid(refs, mapped.fieldErrors);
  });

  function submit(request: NewProjectRequest) {
    const errors = validateNewProject(kind, request);
    setFormError(null);
    setIssues([]);
    setFieldErrors(errors);
    if (hasErrors(errors)) {
      focusFirstInvalid(refs, errors);
      return;
    }
    mutation.mutate(request);
  }

  function clearError(field: ProjectField) {
    setFieldErrors((errors) => ({ ...errors, [field]: undefined }));
  }

  /** 換了來源（或檔案、專案）：上一次送出留下的來源問題與說明都不再適用。 */
  function clearSourceErrors() {
    setIssues([]);
    setFormError(null);
    setFieldErrors((errors) => ({ ...errors, source: undefined, template: undefined, copyFrom: undefined }));
  }

  return {
    submit,
    clearError,
    clearSourceErrors,
    fieldErrors,
    formError,
    issues,
    isPending: mutation.isPending,
    ...fieldRefs,
  };
}
