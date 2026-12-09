import { ApiError, isApiError } from '../../api/http';

export interface BlueprintIssue {
  readonly path: string;
  readonly message: string;
}

export interface SplitIssues {
  /** 藍圖檔裡的問題：path 是檔案裡的位置（以 / 開頭的 JSON Pointer）。 */
  readonly issues: readonly BlueprintIssue[];
  /** 扣掉藍圖檔的問題之後剩下的錯誤（欄位的問題、其他的失敗）；沒有就是 null。 */
  readonly rest: unknown;
}

/** 清單裡對「整份檔案」的問題顯示的位置（後端讀檔階段的問題指不到節點，路徑是空字串）。 */
// i18n-ignore：只留給測試與比對的原文；畫面上的字在 BlueprintIssueList 裡翻譯
export const FILE_ISSUE_LABEL = '整份檔案';

/** 匯入的摘要不在藍圖檔裡：它的問題要對到摘要欄位，不算檔案的問題。 */
const SUMMARY_PATH = '/summary';

function isFileIssue(error: ApiError, path: string | null): path is string {
  if (path === null || path === SUMMARY_PATH) return false;
  return path === '' || path.startsWith('/') || error.code === 'changeset.invalid';
}

/**
 * 開專案的 422 把代號、名稱的問題與藍圖檔的問題放在同一份 details：以 / 開頭的路徑是藍圖檔裡的位置、空字串是讀檔階段的問題（語法、空文件、太大），要逐條列出，
 * 其他的才對到表單欄位。匯入既有專案的 `changeset.invalid` 整份 details 都指向檔案。
 */
export function splitBlueprintIssues(error: unknown): SplitIssues {
  if (!isApiError(error)) return { issues: [], rest: error };
  const issues: BlueprintIssue[] = [];
  const others = error.details.filter((detail) => {
    if (!isFileIssue(error, detail.path)) return true;
    issues.push({ path: detail.path, message: detail.message });
    return false;
  });
  if (issues.length === 0) return { issues, rest: error };
  if (others.length === 0) return { issues, rest: null };
  const { status, code, message, data, retryAfterSeconds } = error;
  return { issues, rest: new ApiError({ status, code, message, details: others, data, retryAfterSeconds }) };
}
