import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { afterEach, describe, expect, it } from 'vitest';
import { lazyLabels } from './lazyLabels';

const TEST_LOCALE = 'en';
const SOURCE = 'zh-Hant';

describe('lazyLabels', () => {
  afterEach(() => {
    i18n.activate(SOURCE);
  });

  it('讀的時候才翻譯：換語系之後同一個物件讀出新語系的字', () => {
    // Arrange
    const labels = lazyLabels<'high' | 'low'>({ high: msg`高`, low: msg`低` });
    const highId = msg`高`.id;
    i18n.load(TEST_LOCALE, { [highId]: 'High' });

    // Act
    const before = labels.high;
    i18n.activate(TEST_LOCALE);
    const after = labels.high;

    // Assert
    expect(before).toBe('高');
    expect(after).toBe('High');
  });

  it('列舉得到每一個 key，Object.entries 拿到的是翻好的字串', () => {
    // Arrange
    const labels = lazyLabels<'a' | 'b'>({ a: msg`甲`, b: msg`乙` });

    // Act
    const entries = Object.entries(labels);

    // Assert
    expect(entries).toEqual([
      ['a', '甲'],
      ['b', '乙'],
    ]);
  });

  it('不能修改', () => {
    // Arrange
    const labels = lazyLabels<'a'>({ a: msg`甲` });

    // Act
    const write = () => {
      (labels as Record<string, string>).a = '改';
    };

    // Assert
    expect(write).toThrow(TypeError);
    expect(labels.a).toBe('甲');
  });
});
