import { firstSupportedLocale, isLocale, SOURCE_LOCALE, PSEUDO_LOCALE, type CatalogLocale, type Locale } from './locales';

/** 這台瀏覽器上次用的語系；登入前的頁面與重新整理後第一個畫面都靠它，不會先閃一下別的語言。鍵名要和 public/theme-init.js 一致。 */
export const LOCALE_STORAGE_KEY = 'i18n.locale';

export interface LocaleChoices {
  /** 個人設定；null 是跟著瀏覽器。 */
  readonly preference: Locale | null;
  /** navigator.languages：依偏好的順序。 */
  readonly browserLanguages: readonly string[];
  readonly organizationLocale: Locale;
}

/** 登入後該用的語系：個人設定、瀏覽器、組織的預設，第一個有的（internal/planning/i18n.md 第 3 節）。 */
export function resolveLocale({ preference, browserLanguages, organizationLocale }: LocaleChoices): Locale {
  return preference ?? firstSupportedLocale(browserLanguages) ?? organizationLocale;
}

/** 讀不到（私密瀏覽、被擋下）或內容不支援時是 null。 */
export function readStoredLocale(): Locale | null {
  try {
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    return isLocale(stored) ? stored : null;
  } catch {
    return null;
  }
}

/** 寫不進去時這次照樣套用，下次載入再依瀏覽器決定：只是顯示偏好，不值得打斷使用者。 */
export function storeLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // 見上面的說明。
  }
}

/** 開發環境網址帶 ?lang=pseudo 時用擬語系（找漏抽的字串）；正式環境不認。 */
function isPseudoRequested(): boolean {
  return import.meta.env.DEV && new URLSearchParams(globalThis.location.search).get('lang') === PSEUDO_LOCALE;
}

/** 畫面第一次出現之前的語系：擬語系（只有開發）、這台瀏覽器上次用的、瀏覽器的語言、繁中。 */
export function initialLocale(): CatalogLocale {
  if (isPseudoRequested()) return PSEUDO_LOCALE;
  return readStoredLocale() ?? firstSupportedLocale(globalThis.navigator.languages) ?? SOURCE_LOCALE;
}

/** 擬語系的字句是繁中拉長的，<html lang>、Accept-Language 都當繁中。 */
export function realLocaleOf(locale: string): Locale {
  return isLocale(locale) ? locale : SOURCE_LOCALE;
}
