import { i18n } from '@lingui/core';
import { afterEach, describe, expect, it } from 'vitest';
import { applyLocale } from './applyLocale';
import { LOCALE_STORAGE_KEY } from './localeResolution';

afterEach(async () => {
  await applyLocale('zh-Hant');
  document.documentElement.lang = '';
});

describe('applyLocale', () => {
  it('啟用語系、改 <html lang>、記在這台瀏覽器', async () => {
    // Arrange & Act
    await applyLocale('ja');

    // Assert
    expect(i18n.locale).toBe('ja');
    expect(document.documentElement.lang).toBe('ja');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ja');
  });

  it('擬語系的 <html lang> 是繁中，也不記下來', async () => {
    // Arrange
    localStorage.clear();

    // Act
    await applyLocale('pseudo');

    // Assert
    expect(i18n.locale).toBe('pseudo');
    expect(document.documentElement.lang).toBe('zh-Hant');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
  });
});
