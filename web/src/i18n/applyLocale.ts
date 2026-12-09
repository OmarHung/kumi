import { loadCatalog } from './catalogs';
import { storeLocale, realLocaleOf } from './localeResolution';
import { PSEUDO_LOCALE, type CatalogLocale } from './locales';

let pendingLocale: CatalogLocale | null = null;

/**
 * 切換介面語言：載入語系檔、啟用、改 <html lang>、記在這台瀏覽器。不重新整理頁面。
 * 載入失敗時丟出例外、什麼都不改（目前的語言照舊）。換語言之後伺服器回的文字要重抓，由呼叫的人讓查詢快取失效。
 */
export async function applyLocale(locale: CatalogLocale): Promise<void> {
  pendingLocale = locale;
  try {
    await loadCatalog(locale);
    document.documentElement.lang = realLocaleOf(locale);
    if (locale !== PSEUDO_LOCALE) storeLocale(locale);
  } finally {
    if (pendingLocale === locale) pendingLocale = null;
  }
}

/** 正在換過去的語言（語系檔還在載入）；沒有是 null。讓 useSessionLocale 不把同一次切換再做一遍。 */
export function localeBeingApplied(): CatalogLocale | null {
  return pendingLocale;
}
