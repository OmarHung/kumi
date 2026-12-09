import { defineConfig } from '@lingui/conf';
import { formatter } from '@lingui/format-po';
import { LOCALES, PSEUDO_LOCALE, SOURCE_LOCALE } from './src/i18n/locales.ts';

// 繁中是原文（程式裡直接寫），其他語系是翻譯；清單只有 src/i18n/locales.ts 一份。
// 少了翻譯時：簡中先用繁中，其他語系先用英文（翻譯的完整由 npm run lint 的檢查擋，這裡只是保險）。
export default defineConfig({
  sourceLocale: SOURCE_LOCALE,
  locales: [...LOCALES.map((locale) => locale.code), PSEUDO_LOCALE],
  // 原文是中文：擬語系的轉換只動拉丁字母，漢字不變，所以靠前後綴看出哪些句子經過語系檔、哪些是漏抽的寫死字串。
  pseudoLocale: { locale: PSEUDO_LOCALE, prepend: '⟦', append: '⟧' },
  fallbackLocales: { 'zh-Hans': 'zh-Hant', ja: 'en', ko: 'en', fr: 'en', de: 'en', es: 'en' },
  catalogs: [
    {
      path: '<rootDir>/src/locales/{locale}/messages',
      include: ['src'],
      exclude: ['**/*.test.*', 'src/test/**', 'src/locales/**'],
    },
  ],
  // 不記行號：每改一行程式，八份語系檔都跟著變，差異會淹沒真正的翻譯修改。
  format: formatter({ lineNumbers: false }),
});
