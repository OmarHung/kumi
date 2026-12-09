import { t } from '@lingui/core/macro';
/** 匯入頁上的文字：摘要、按鈕、成功的提示、檔案大小（PM-4b）。純函式，方便測。 */

export function summaryText(total: number, importable: number): string {
  const invalid = total - importable;
  if (invalid === 0) return t`共 ${total} 列；全部可以匯入`;
  return t`共 ${total} 列；${importable} 列可以匯入，${invalid} 列有問題`;
}

/** 主要按鈕的文字：全部可以、略過幾列、沒有可以匯入的（按鈕停用，原因另外寫）。 */
export function importButtonLabel(importable: number, skipped: number): string {
  if (importable === 0) return t({ message: '匯入', comment: '按鈕：匯入檔案裡的項目' });
  if (skipped === 0) return t`匯入 ${importable} 個項目`;
  return t`匯入沒問題的 ${importable} 個項目（略過 ${skipped} 列）`;
}

/** 成功後專案頁上的提示；編號是匯入的第一個與最後一個（照列的順序）。 */
export function importedNotice(count: number, createdKeys: readonly string[]): string {
  const first = createdKeys[0];
  const last = createdKeys[createdKeys.length - 1];
  if (first === undefined || last === undefined) return t`已匯入 ${count} 個項目。`;
  const range = first === last ? first : t`${first}～${last}`;
  return t`已匯入 ${count} 個項目（${range}）。`;
}

const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * 1024;

export function formatFileSize(bytes: number): string {
  if (bytes >= MEGABYTE) return `${(bytes / MEGABYTE).toFixed(1)} MB`;
  return `${String(Math.max(1, Math.round(bytes / KILOBYTE)))} KB`;
}

/** 一句話：第 5 列「負責人」：找不到…；整列的問題沒有欄位名稱。 */
export function issueSentence(issue: { readonly line: number; readonly field: string | null; readonly message: string }): string {
  const line = issue.line;
  const field = issue.field;
  const message = issue.message;
  return field === null ? t`第 ${line} 列：${message}` : t`第 ${line} 列「${field}」：${message}`;
}
