import { SITE_NAME_MAX, SITE_URL_MAX } from '../../api/sites';
import type { FieldErrors, FieldMapping } from '../../lib/formErrors';

export type SiteField = 'name' | 'url';

/** 順序就是畫面上的順序（第一個有問題的欄位拿到焦點）。 */
export const SITE_FIELDS: readonly SiteField[] = ['name', 'url'];

export const SITE_ERROR_MAPPING: FieldMapping<SiteField> = {
  fields: SITE_FIELDS,
  codes: {
    'site.name_taken': 'name',
    'site.name_required': 'name',
    'site.name_too_long': 'name',
    'site.url_invalid': 'url',
  },
};

/** 網址是 http 或 https 由伺服器檢查（規則只有一份）；這裡只擋不用送出去就知道的問題。 */
export function validateSiteUrl(url: string): string | undefined {
  return url.trim().length > SITE_URL_MAX ? `網址最多 ${String(SITE_URL_MAX)} 個字。` : undefined;
}

/** 網址是 http 或 https 由伺服器檢查（規則只有一份）；這裡只擋不用送出去就知道的問題。 */
export function validateSite(name: string, url: string): FieldErrors<SiteField> {
  return {
    name: name.trim() === '' ? '請輸入網站名稱。' : name.trim().length > SITE_NAME_MAX ? `名稱最多 ${String(SITE_NAME_MAX)} 個字。` : undefined,
    url: validateSiteUrl(url),
  };
}
