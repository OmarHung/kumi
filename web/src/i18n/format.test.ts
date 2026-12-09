import { i18n } from '@lingui/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collator, formatNumber, listFormat, numberFormat, relativeTimeFormat, segmenter } from './format';

const original = i18n.locale;

function activate(locale: string): void {
  i18n.loadAndActivate({ locale, messages: {} });
}

beforeEach(() => {
  activate('zh-Hant');
});
afterEach(() => {
  activate(original === '' ? 'zh-Hant' : original);
});

describe('數字', () => {
  it('繁中用千分位逗號，和以前寫死 en-US 的結果一樣', () => {
    // Arrange
    activate('zh-Hant');

    // Act
    const text = formatNumber(1234567.5);

    // Assert
    expect(text).toBe('1,234,567.5');
  });

  it('依呼叫當下的語系格式化，切換語系後下一次呼叫就換了', () => {
    // Arrange
    const format = (): string => formatNumber(1234567.5);

    // Act
    activate('de');
    const german = format();
    activate('en');
    const english = format();

    // Assert
    expect(german).toBe('1.234.567,5');
    expect(english).toBe('1,234,567.5');
  });

  it('擬語系當成繁中', () => {
    // Arrange
    activate('pseudo');

    // Act
    const resolved = numberFormat().resolvedOptions().locale;

    // Assert
    expect(resolved).toBe(new Intl.NumberFormat('zh-Hant').resolvedOptions().locale);
  });

  it('還沒啟用語系（空字串）時也當成繁中，不丟例外', () => {
    // Arrange
    i18n.loadAndActivate({ locale: '', messages: {} });

    // Act
    const text = formatNumber(1000);

    // Assert
    expect(text).toBe('1,000');
  });

  it('同一個語系與選項拿到同一個格式器，選項不同就不同', () => {
    // Arrange
    const a = numberFormat({ maximumFractionDigits: 2 });

    // Act
    const b = numberFormat({ maximumFractionDigits: 2 });
    const c = numberFormat({ maximumFractionDigits: 3 });

    // Assert
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it('不同語系各有自己的格式器', () => {
    // Arrange
    activate('en');
    const english = numberFormat();

    // Act
    activate('de');
    const german = numberFormat();

    // Assert
    expect(german).not.toBe(english);
  });
});

describe('其他格式器', () => {
  it('相對時間依語系輸出', () => {
    // Arrange
    activate('en');

    // Act
    const text = relativeTimeFormat({ numeric: 'auto' }).format(-1, 'day');

    // Assert
    expect(text).toBe('yesterday');
  });

  it('繁中的相對時間', () => {
    // Arrange & Act
    const text = relativeTimeFormat({ numeric: 'auto' }).format(-5, 'minute');

    // Assert
    expect(text).toBe('5 分鐘前');
  });

  it('排序器照選項比對數字', () => {
    // Arrange
    const compare = collator({ numeric: true, sensitivity: 'base' });

    // Act
    const sorted = ['第 10 版', '第 2 版'].toSorted((a, b) => compare.compare(a, b));

    // Assert
    expect(sorted).toEqual(['第 2 版', '第 10 版']);
  });

  it('斷字器以使用者看到的字為單位', () => {
    // Arrange
    const text = 'a👨\u200d👩\u200d👧b';

    // Act
    const parts = Array.from(segmenter({ granularity: 'grapheme' }).segment(text), (part) => part.segment);

    // Assert
    expect(parts).toHaveLength(3);
  });

  it('清單格式依語系連接', () => {
    // Arrange
    activate('en');

    // Act
    const text = listFormat({ type: 'conjunction' }).format(['a', 'b', 'c']);

    // Assert
    expect(text).toBe('a, b, and c');
  });
});
