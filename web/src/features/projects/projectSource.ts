import { t } from '@lingui/core/macro';
import type { BlueprintFile, BlueprintPreviewRequest, NewProjectRequest } from '../../api/types';

/** 新專案的藍圖來源（對話框的「起點」）：三選一，送出時只送選到的那一種。 */
export type ProjectSource = 'template' | 'blueprint' | 'copy';

export function sourceOptions(): readonly { readonly value: ProjectSource; readonly label: string }[] {
  return [
    { value: 'template', label: t`模板` },
    { value: 'blueprint', label: t`藍圖檔` },
    { value: 'copy', label: t`複製專案` },
  ];
}

export interface SourceChoice {
  readonly kind: ProjectSource;
  readonly template: string;
  readonly blueprint: BlueprintFile | null;
  /** 讀檔時產生的識別（`useBlueprintFile`）；預覽的查詢鍵用它。 */
  readonly blueprintId: string | null;
  readonly copyFrom: string;
  readonly includeExamples: boolean;
}

/** 範例項目只有模板有；藍圖檔與複製的來源忽略它，所以不送。 */
export function sourceRequest(choice: SourceChoice): Pick<NewProjectRequest, 'template' | 'blueprint' | 'copyFrom' | 'includeExamples'> {
  switch (choice.kind) {
    case 'template':
      return { template: choice.template, includeExamples: choice.includeExamples };
    case 'blueprint':
      return choice.blueprint === null ? {} : { blueprint: choice.blueprint };
    case 'copy':
      return { copyFrom: choice.copyFrom };
  }
}

/** 要預覽的來源；還沒選好（沒有檔案、沒選專案）或是模板（模板自己帶預覽）是 null。 */
export function previewRequestOf(choice: SourceChoice): BlueprintPreviewRequest | null {
  if (choice.kind === 'blueprint') return choice.blueprint === null ? null : { blueprint: choice.blueprint };
  return choice.kind === 'copy' && choice.copyFrom !== '' ? { copyFrom: choice.copyFrom } : null;
}

/** 預覽的查詢鍵：請求本身（整份檔案的文字）不放進鍵，用讀檔時的識別或來源專案的代號；沒有要預覽的是 null。 */
export function previewSourceIdOf(choice: SourceChoice): string | null {
  if (choice.kind === 'blueprint') return choice.blueprint === null || choice.blueprintId === null ? null : `file:${choice.blueprintId}`;
  return choice.kind === 'copy' && choice.copyFrom !== '' ? `copy:${choice.copyFrom}` : null;
}
