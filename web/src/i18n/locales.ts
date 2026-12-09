/**
 * 網頁支援的語系：唯一的清單（internal/planning/i18n.md）。繁中是原文，程式裡寫的就是繁中，其他語系是翻譯。
 * 代碼要和伺服器的 Kumi.Abstractions/Locales.cs 一致（兩邊各有測試釘住同一份清單）。
 * 這個檔案被 lingui.config.ts 直接載入（不經過 Vite 的轉換），所以不能用 Lingui 的 macro。
 */
export const SOURCE_LOCALE = 'zh-Hant';

/** 使用者選得到的語系，依選單的順序。名稱一律用那個語言自己的寫法（不翻譯），不懂目前介面語言的人也找得到自己的。 */
export const LOCALES = [
  { code: 'zh-Hant', name: '繁體中文' },
  { code: 'zh-Hans', name: '简体中文' },
  { code: 'en', name: 'English' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
] as const;

export type Locale = (typeof LOCALES)[number]['code'];

/** 開發時找漏抽的字串用的擬語系（每句前後加 ⟦ ⟧，拉丁字母換成帶重音的；不拉長，原文是中文時拉長沒有參考價值）；正式環境選不到。 */
export const PSEUDO_LOCALE = 'pseudo';

export type CatalogLocale = Locale | typeof PSEUDO_LOCALE;

const CODES: ReadonlySet<string> = new Set(LOCALES.map((locale) => locale.code));

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && CODES.has(value);
}

/** 語系的顯示名稱（那個語言自己的寫法）。 */
export function localeName(locale: Locale): string {
  return LOCALES.find((candidate) => candidate.code === locale)?.name ?? locale;
}

const TRADITIONAL_REGIONS: ReadonlySet<string> = new Set(['tw', 'hk', 'mo']);

/**
 * 把一個 BCP 47 的語言標籤（瀏覽器的 navigator.languages、Accept-Language 的一項）對到支援的語系；對不上是 null。
 * 中文先看文字（Hant／Hans），再看地區（台灣、香港、澳門是繁體，其他地區是簡體），只寫 zh 的算原文（繁中）。
 * 規則要和伺服器的 Locales.Match 一致。
 */
export function matchLocale(tag: string): Locale | null {
  const parts = tag.trim().replaceAll('_', '-').toLowerCase().split('-').filter((part) => part !== '');
  const [language, ...rest] = parts;
  if (language === undefined) return null;
  if (language === 'zh') return matchChinese(rest);
  return isLocale(language) ? language : null;
}

function matchChinese(subtags: readonly string[]): Locale {
  if (subtags.includes('hant')) return 'zh-Hant';
  if (subtags.includes('hans')) return 'zh-Hans';
  const region = subtags.find((subtag) => subtag.length === 2);
  if (region === undefined) return 'zh-Hant';
  return TRADITIONAL_REGIONS.has(region) ? 'zh-Hant' : 'zh-Hans';
}

/** 一串語言標籤（依偏好的順序）裡第一個支援的；都對不上是 null。 */
export function firstSupportedLocale(tags: readonly string[]): Locale | null {
  for (const tag of tags) {
    const locale = matchLocale(tag);
    if (locale !== null) return locale;
  }
  return null;
}
