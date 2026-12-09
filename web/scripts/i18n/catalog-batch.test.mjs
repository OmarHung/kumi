import { describe, expect, it } from 'vitest';
import { applyTranslations, pendingEntries, reviewTranslations } from './catalog-batch.mjs';

function entry(message, translation = '', extra = {}) {
  return { message, translation, obsolete: false, comments: [], origin: [['src/a.tsx', null]], extra: { flags: [], translatorComments: [] }, ...extra };
}

describe('pendingEntries', () => {
  it('只列出還沒翻的、沒過時的，依出現的檔案排序，帶上 context 與給譯者的說明', () => {
    // Arrange
    const catalog = {
      done: entry('儲存', 'Save'),
      old: entry('舊的', '', { obsolete: true }),
      late: entry('關閉', '', { context: '對話框的按鈕', origin: [['src/z.tsx', null]] }),
      early: entry('高', '', { comments: ['優先順序'], origin: [['src/b.tsx', null], ['src/b.tsx', null]] }),
    };

    // Act
    const result = pendingEntries(catalog);

    // Assert
    expect(result).toEqual([
      { id: 'early', source: '高', comment: '優先順序', files: ['src/b.tsx'], translation: '' },
      { id: 'late', source: '關閉', context: '對話框的按鈕', files: ['src/z.tsx'], translation: '' },
    ]);
  });

  it('all 時連已經翻好的也列出，帶著現有的翻譯', () => {
    // Arrange
    const catalog = { done: entry('儲存', 'Save') };

    // Act
    const result = pendingEntries(catalog, { all: true });

    // Assert
    expect(result).toEqual([{ id: 'done', source: '儲存', files: ['src/a.tsx'], translation: 'Save' }]);
  });
});

describe('applyTranslations', () => {
  it('寫回翻譯，不改原本的物件', () => {
    // Arrange
    const catalog = { a: entry('已載入 {count} 個') };

    // Act
    const { catalog: next, applied, issues } = applyTranslations(catalog, [{ id: 'a', translation: '{count, plural, one {{count} loaded} other {{count} loaded}}' }], 'en');

    // Assert
    expect(issues).toEqual([]);
    expect(applied).toBe(1);
    expect(next.a.translation).toBe('{count, plural, one {{count} loaded} other {{count} loaded}}');
    expect(catalog.a.translation).toBe('');
  });

  it('佔位符不一致、標籤少了、找不到編號、該語言不該有漢字的都擋下，其餘照寫', () => {
    // Arrange
    const catalog = {
      a: entry('項目 {itemKey}'),
      b: entry('按 <0>這裡</0>'),
      c: entry('儲存'),
      d: entry('取消'),
    };
    const records = [
      { id: 'a', translation: 'Item {key}' },
      { id: 'b', translation: 'Click here' },
      { id: 'c', translation: '儲存' },
      { id: 'missing', translation: 'x' },
      { id: 'd', translation: 'Cancel' },
    ];

    // Act
    const { catalog: next, applied, issues } = applyTranslations(catalog, records, 'en');

    // Assert
    expect(applied).toBe(1);
    expect(next.d.translation).toBe('Cancel');
    expect(next.a.translation).toBe('');
    expect(issues.map((issue) => issue.id)).toEqual(['a', 'b', 'c', 'missing']);
  });

  it('撇號把佔位符變成文字時擋下（ICU 的跳脫）', () => {
    // Arrange
    const catalog = { a: entry('刪除 {name}') };

    // Act
    const { applied, issues } = applyTranslations(catalog, [{ id: 'a', translation: "Supprimer l'{name}" }], 'fr');

    // Assert
    expect(applied).toBe(0);
    expect(issues).toHaveLength(1);
  });

  it('空的翻譯略過，不算錯也不寫', () => {
    // Arrange
    const catalog = { a: entry('儲存', 'Save') };

    // Act
    const { catalog: next, applied, issues } = applyTranslations(catalog, [{ id: 'a', translation: '  ' }], 'en');

    // Assert
    expect(applied).toBe(0);
    expect(issues).toEqual([]);
    expect(next.a.translation).toBe('Save');
  });
});

describe('reviewTranslations', () => {
  it('只檢查不寫：列出有問題的與還沒翻的，翻好的算進 ready', () => {
    // Arrange
    const catalog = { a: entry('儲存'), b: entry('{count} 個'), c: entry('關閉') };
    const records = [
      { id: 'a', translation: 'Save' },
      { id: 'b', translation: 'items' },
      { id: 'c', translation: '' },
    ];

    // Act
    const result = reviewTranslations(catalog, records, 'en');

    // Assert
    expect(result.ready).toBe(1);
    expect(result.untranslated).toEqual(['c']);
    expect(result.issues.map(({ id }) => id)).toEqual(['b']);
    expect(catalog.a.translation).toBe('');
  });
});
