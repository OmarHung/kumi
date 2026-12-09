import { i18n } from '@lingui/core';
import { PSEUDO_LOCALE, SOURCE_LOCALE } from './locales';

/**
 * 數字、相對時間、排序、斷字與清單的格式器，依「呼叫當下」的語系取用。
 * 不能在模組層級建好留著：模組載入時還不知道使用者選了哪個語系，切換語系後也不會跟著變。
 * 每個語系與選項只建一次（建格式器比呼叫它貴很多）。
 */

/** 擬語系是除錯用的、沒有自己的格式，和原文一樣；還沒啟用任何語系（空字串）時也一樣。 */
function activeLocale(): string {
  const locale = i18n.locale;
  return locale === '' || locale === PSEUDO_LOCALE ? SOURCE_LOCALE : locale;
}

function cached<Options, Formatter>(create: (locale: string, options: Options | undefined) => Formatter) {
  const formatters = new Map<string, Formatter>();
  return (options?: Options): Formatter => {
    const locale = activeLocale();
    const key = `${locale}|${options === undefined ? '' : JSON.stringify(options)}`;
    const existing = formatters.get(key);
    if (existing !== undefined) return existing;
    const created = create(locale, options);
    formatters.set(key, created);
    return created;
  };
}

export const numberFormat = cached<Intl.NumberFormatOptions, Intl.NumberFormat>((locale, options) => new Intl.NumberFormat(locale, options));

export const relativeTimeFormat = cached<Intl.RelativeTimeFormatOptions, Intl.RelativeTimeFormat>(
  (locale, options) => new Intl.RelativeTimeFormat(locale, options),
);

export const collator = cached<Intl.CollatorOptions, Intl.Collator>((locale, options) => new Intl.Collator(locale, options));

export const segmenter = cached<Intl.SegmenterOptions, Intl.Segmenter>((locale, options) => new Intl.Segmenter(locale, options));

export const listFormat = cached<Intl.ListFormatOptions, Intl.ListFormat>((locale, options) => new Intl.ListFormat(locale, options));

/** 依目前語系把數字格式化（千分位等）。 */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  return numberFormat(options).format(value);
}
