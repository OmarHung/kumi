import type { Template } from './types';

/** 藍圖檔的原文：上傳的檔案原樣送出，伺服器讀（單純的藍圖或匯出檔都收）。 */
export interface BlueprintFile {
  readonly text: string;
  readonly format: 'yaml' | 'json';
}

/** 從藍圖檔或複製專案開專案前的預覽（POST /v1/projects/blueprint-preview），形狀和模板的預覽一樣。 */
export type BlueprintPreview = Pick<Template, 'name' | 'description' | 'workflows' | 'parents' | 'fields'>;

/** 藍圖預覽的請求：blueprint 與 copyFrom 剛好給一個。 */
export interface BlueprintPreviewRequest {
  readonly blueprint?: BlueprintFile;
  readonly copyFrom?: string;
}
