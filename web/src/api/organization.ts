import type { Locale } from '../i18n/locales';
import { apiRequest } from './http';
import type { OrganizationProfile } from './types';

/** 組織的名稱、時區與預設語言；任何有效的組織成員都讀得到。 */
export function getOrganization(signal?: AbortSignal): Promise<OrganizationProfile> {
  return apiRequest<OrganizationProfile>('/v1/organization', { signal });
}

/**
 * 改組織的預設語言：只有組織管理員（其他人 403）。回傳改完的組織資料。
 * 別的帳號的工作階段最多 30 秒後才看到新值。失敗：422 locale.unsupported（細項路徑 defaultLocale）。
 */
export function setOrganizationDefaultLocale(defaultLocale: Locale): Promise<OrganizationProfile> {
  return apiRequest<OrganizationProfile>('/v1/organization/default-locale', { method: 'PUT', body: { defaultLocale } });
}
