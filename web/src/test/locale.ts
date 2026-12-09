import { http } from 'msw';
import type { OrganizationProfile } from '../api/types';
import type { Locale } from '../i18n/locales';
import { failure, ok } from './api';
import { server } from './server';

export interface LocaleServer {
  /** PUT /v1/account/locale 收到的內文（失敗的也算）。 */
  readonly accountPuts: unknown[];
  /** PUT /v1/organization/default-locale 收到的內文（失敗的也算）。 */
  readonly organizationPuts: unknown[];
  /** 下一次寫入回 422 locale.unsupported。 */
  readonly rejectNext: () => void;
}

export const exampleOrganization: OrganizationProfile = {
  organizationId: '0190a000-0000-7000-8000-0000000000a1',
  name: '範例組織',
  timeZone: 'Asia/Taipei',
  defaultLocale: 'zh-Hant',
};

/** 語言偏好與組織預設語言的假後端（有狀態：存了再讀得到）。 */
export function serveLocale(organization: OrganizationProfile = exampleOrganization): LocaleServer {
  let current = organization;
  let isRejecting = false;
  const accountPuts: unknown[] = [];
  const organizationPuts: unknown[] = [];
  const unsupported = (path: string) => failure(422, 'locale.unsupported', '不支援這個語言。', [{ code: 'locale.unsupported', path, message: '不支援這個語言。' }]);
  server.use(
    http.put('/v1/account/locale', async ({ request }) => {
      const body = (await request.json()) as { locale: Locale | null };
      accountPuts.push(body);
      if (isRejecting) {
        isRejecting = false;
        return unsupported('locale');
      }
      return ok({ localePreference: body.locale });
    }),
    http.get('/v1/organization', () => ok(current)),
    http.put('/v1/organization/default-locale', async ({ request }) => {
      const body = (await request.json()) as { defaultLocale: Locale };
      organizationPuts.push(body);
      if (isRejecting) {
        isRejecting = false;
        return unsupported('defaultLocale');
      }
      current = { ...current, defaultLocale: body.defaultLocale };
      return ok(current);
    }),
  );
  return {
    accountPuts,
    organizationPuts,
    rejectNext: () => {
      isRejecting = true;
    },
  };
}
