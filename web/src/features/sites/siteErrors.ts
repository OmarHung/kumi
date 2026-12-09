import { t } from '@lingui/core/macro';
import { errorMessage, isApiError } from '../../api/http';

const HTTP_FORBIDDEN = 403;

/** 連結專案被擋（沒有 project.manage）：說清楚要找誰。其他原因照伺服器的訊息。 */
export function linkProjectErrorMessage(error: unknown): string {
  return isApiError(error) && error.status === HTTP_FORBIDDEN
    ? t`要有這個專案的管理權限才能連結，請專案管理者連。`
    : errorMessage(error);
}
