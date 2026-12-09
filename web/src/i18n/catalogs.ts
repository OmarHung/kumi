import { i18n, type Messages } from '@lingui/core';
import type { CatalogLocale } from './locales';

/**
 * 各語系的語系檔，用到才載入（英文的使用者不下載繁中，反之亦然）。
 * 繁中也要載入自己的：正式建置會把程式裡的原文換成雜湊的編號，原文只留在語系檔裡。
 */
const LOADERS: Readonly<Record<CatalogLocale, () => Promise<{ messages: Messages }>>> = {
  'zh-Hant': () => import('../locales/zh-Hant/messages.po'),
  'zh-Hans': () => import('../locales/zh-Hans/messages.po'),
  en: () => import('../locales/en/messages.po'),
  ja: () => import('../locales/ja/messages.po'),
  ko: () => import('../locales/ko/messages.po'),
  fr: () => import('../locales/fr/messages.po'),
  de: () => import('../locales/de/messages.po'),
  es: () => import('../locales/es/messages.po'),
  // 擬語系只給開發時找漏包的字串：正式建置時 DEV 是 false，這個 import 是死碼，語系檔不會打包進去。
  pseudo: () =>
    import.meta.env.DEV
      ? import('../locales/pseudo/messages.po')
      : Promise.reject(new Error('The pseudo locale is only available in development builds.')),
};

/** 載入語系檔並切換；畫面上用 useLingui 的元件會跟著重畫。 */
export async function loadCatalog(locale: CatalogLocale): Promise<void> {
  const { messages } = await LOADERS[locale]();
  i18n.loadAndActivate({ locale, messages });
}
