import { i18n } from '@lingui/core';
import { useQueryClient, type Query, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { queryKeys } from '../api/queryKeys';
import type { SessionUser } from '../api/types';
import { applyLocale, localeBeingApplied } from './applyLocale';
import { resolveLocale } from './localeResolution';
import { PSEUDO_LOCALE } from './locales';

function isNotSession(query: Query): boolean {
  return query.queryKey[0] !== queryKeys.session[0];
}

/** 換了語言：伺服器回的文字（錯誤訊息、系統產生的名稱）要用新的語系重抓；登入狀態本身不用。 */
export function invalidateAfterLocaleChange(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ predicate: isNotSession });
}

/**
 * 登入之後依這個人的設定決定介面語言（個人設定、瀏覽器、組織的預設），和目前的不同就換，
 * 並讓查詢快取（登入狀態除外）全部失效：伺服器回的文字要用新的語系重抓。登出不換（登入頁維持這台瀏覽器上次用的）。
 * 擬語系（開發時找漏抽的字串）不被覆蓋。載入語系檔失敗時維持目前的語言，不打斷使用者。
 */
export function useSessionLocale(user: SessionUser | null | undefined): void {
  const queryClient = useQueryClient();
  const preference = user?.localePreference;
  const organizationLocale = user?.organizationLocale;
  const isSignedIn = user !== null && user !== undefined;

  useEffect(() => {
    if (!isSignedIn || organizationLocale === undefined || i18n.locale === PSEUDO_LOCALE) return;
    const target = resolveLocale({
      preference: preference ?? null,
      browserLanguages: globalThis.navigator.languages,
      organizationLocale,
    });
    // 別處（語言設定）正在換成同一個語言時不再做一遍：那邊會負責讓快取失效。
    if (target === i18n.locale || target === localeBeingApplied()) return;
    void applyLocale(target)
      .then(() => invalidateAfterLocaleChange(queryClient))
      .catch(() => {
        // 語系檔載不到（斷線）：維持目前的語言，下次登入狀態更新時再試。
      });
  }, [isSignedIn, preference, organizationLocale, queryClient]);
}
