import { t } from '@lingui/core/macro';
import type { NewProjectRequest } from '../../api/types';
import type { FieldErrors, FieldMapping } from '../../lib/formErrors';
import type { ProjectSource } from './projectSource';

/** 和後端 WorkRules 相同；前端先檢查只是為了早一點告訴使用者，最後仍以後端為準。 */
export const PROJECT_KEY_PATTERN = /^[A-Z][A-Z0-9]{1,9}$/;
export const PROJECT_KEY_MAX_LENGTH = 10;
export const PROJECT_NAME_MAX_LENGTH = 100;

/** source：來源本身的問題（沒給、給了兩個以上），顯示在目前選的那個來源的欄位上。 */
export type ProjectField = 'key' | 'name' | 'source' | 'template' | 'copyFrom' | 'description';

export const PROJECT_FIELDS: readonly ProjectField[] = ['key', 'name', 'source', 'template', 'copyFrom', 'description'];

export const PROJECT_ERROR_MAPPING: FieldMapping<ProjectField> = {
  fields: PROJECT_FIELDS,
  codes: {
    'project.key_invalid': 'key',
    'project.key_taken': 'key',
    'project.name_required': 'name',
    'project.name_too_long': 'name',
    'template.not_found': 'template',
    'project.source_required': 'source',
    'project.source_conflict': 'source',
    'project.copy_source_not_found': 'copyFrom',
    'project.description_too_long': 'description',
    'project.description_invalid': 'description',
    'project.description_secret': 'description',
  },
};

export function projectKeyHint(): string {
  return t`大寫英文字母開頭，只能有大寫字母與數字，2 到 10 個字元。會成為項目編號的前綴，例如 WEB-12。`;
}

function keyError(key: string): string | undefined {
  if (key === '') {
    return t`請輸入專案代號。`;
  }
  return PROJECT_KEY_PATTERN.test(key)
    ? undefined
    : t`代號要用大寫英文字母開頭，只能有大寫字母與數字，2 到 10 個字元。`;
}

function nameError(name: string): string | undefined {
  if (name === '') {
    return t`請輸入專案名稱。`;
  }
  const max = PROJECT_NAME_MAX_LENGTH;
  return name.length > max ? t`名稱最多 ${max} 個字。` : undefined;
}

/** 回傳每個欄位的問題；沒有問題的欄位是 undefined。 */
export function validateProject(request: NewProjectRequest): FieldErrors<ProjectField> {
  return {
    key: keyError(request.key),
    name: nameError(request.name),
    template: request.template === '' ? t`請選擇模板。` : undefined,
  };
}

/** 藍圖檔與複製專案的來源還沒選好時的說明（模板由 validateProject 檢查）。 */
export function validateSource(kind: ProjectSource, hasBlueprint: boolean, copyFrom: string): FieldErrors<ProjectField> {
  return {
    source: kind === 'blueprint' && !hasBlueprint ? t`請選擇藍圖檔。` : undefined,
    copyFrom: kind === 'copy' && copyFrom === '' ? t`請選擇要複製的專案。` : undefined,
  };
}
