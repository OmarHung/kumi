import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialLocale, LOCALE_STORAGE_KEY, readStoredLocale, realLocaleOf, resolveLocale, storeLocale } from './localeResolution';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('resolveLocale', () => {
  it('有個人設定就用它，不管瀏覽器與組織', () => {
    // Arrange & Act
    const locale = resolveLocale({ preference: 'ja', browserLanguages: ['en-US'], organizationLocale: 'de' });

    // Assert
    expect(locale).toBe('ja');
  });

  it('沒有個人設定時用瀏覽器的第一個支援的語言', () => {
    // Arrange & Act
    const locale = resolveLocale({ preference: null, browserLanguages: ['pt-BR', 'fr-CA', 'en'], organizationLocale: 'de' });

    // Assert
    expect(locale).toBe('fr');
  });

  it('瀏覽器的語言都不支援時用組織的預設', () => {
    // Arrange & Act
    const locale = resolveLocale({ preference: null, browserLanguages: ['pt-BR'], organizationLocale: 'es' });

    // Assert
    expect(locale).toBe('es');
  });

  it('瀏覽器的中文依地區對到繁體或簡體', () => {
    // Arrange & Act & Assert
    expect(resolveLocale({ preference: null, browserLanguages: ['zh-CN'], organizationLocale: 'en' })).toBe('zh-Hans');
    expect(resolveLocale({ preference: null, browserLanguages: ['zh-HK'], organizationLocale: 'en' })).toBe('zh-Hant');
  });
});

describe('記在這台瀏覽器的語系', () => {
  it('存了就讀得到', () => {
    // Arrange & Act
    storeLocale('ko');

    // Assert
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ko');
    expect(readStoredLocale()).toBe('ko');
  });

  it('內容不支援時當作沒有', () => {
    // Arrange
    localStorage.setItem(LOCALE_STORAGE_KEY, 'xx');

    // Act & Assert
    expect(readStoredLocale()).toBeNull();
  });

  it('讀寫被擋下時不丟出錯誤', () => {
    // Arrange
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    // Act & Assert
    expect(readStoredLocale()).toBeNull();
    expect(() => { storeLocale('en'); }).not.toThrow();
  });
});

describe('initialLocale', () => {
  it('先看這台瀏覽器上次用的', () => {
    // Arrange
    vi.stubGlobal('navigator', { languages: ['en-US'] });
    storeLocale('de');

    // Act & Assert
    expect(initialLocale()).toBe('de');
  });

  it('沒有記錄時看瀏覽器的語言', () => {
    // Arrange
    vi.stubGlobal('navigator', { languages: ['ja-JP', 'en'] });

    // Act & Assert
    expect(initialLocale()).toBe('ja');
  });

  it('都沒有時是繁中', () => {
    // Arrange
    vi.stubGlobal('navigator', { languages: ['pt-BR'] });

    // Act & Assert
    expect(initialLocale()).toBe('zh-Hant');
  });

  it('開發環境網址帶 lang=pseudo 時用擬語系', () => {
    // Arrange
    window.history.replaceState(null, '', '/?lang=pseudo');

    // Act
    const locale = initialLocale();
    window.history.replaceState(null, '', '/');

    // Assert
    expect(locale).toBe('pseudo');
  });
});

describe('realLocaleOf', () => {
  it('擬語系當成繁中，其他原樣', () => {
    // Arrange & Act & Assert
    expect(realLocaleOf('pseudo')).toBe('zh-Hant');
    expect(realLocaleOf('fr')).toBe('fr');
  });
});
