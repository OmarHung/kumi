import { pageErrorReporter, type ErrorReporter } from '../lib/errorReporting';
import { applyLocale } from './applyLocale';
import { initialLocale } from './localeResolution';
import { SOURCE_LOCALE, type CatalogLocale } from './locales';

interface BootstrapOptions {
  readonly initial?: CatalogLocale;
  readonly apply?: (locale: CatalogLocale) => Promise<void>;
  readonly reporter?: ErrorReporter;
}

/**
 * 畫面第一次出現之前載好語系檔。語系檔的 chunk 載不到時（斷線、剛升級舊檔不在了）改載原文（繁中），
 * 再失敗也照樣完成：寧可畫面用程式裡的原文渲染，也不要整頁白畫面。每一次失敗都回報。
 */
export async function bootstrapLocale({
  initial = initialLocale(),
  apply = applyLocale,
  reporter = pageErrorReporter(),
}: BootstrapOptions = {}): Promise<void> {
  try {
    await apply(initial);
    return;
  } catch (error) {
    reporter.report('error', error);
  }
  if (initial === SOURCE_LOCALE) return;
  try {
    await apply(SOURCE_LOCALE);
  } catch (error) {
    reporter.report('error', error);
  }
}
