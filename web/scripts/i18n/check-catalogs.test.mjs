import { describe, expect, it } from 'vitest';
import { checkCatalogs, placeholdersOf, translationProblem } from './check-catalogs.mjs';

function entry(message, translation, extra = {}) {
  return { message, translation, obsolete: false, extra: { flags: [] }, ...extra };
}

const IDS = new Set(['a', 'b']);

function run(catalogs, ids = IDS) {
  return checkCatalogs({ extractedIds: ids, catalogs, sourceLocale: 'zh-Hant', pseudoLocale: 'pseudo' });
}

describe('佔位符', () => {
  it.each([
    ['沒有佔位符', []],
    ['你好 {name}', ['name']],
    ['{0} 個項目，{1}', ['0', '1']],
    ['<0>連結</0> 與 <1/>', ['<0>', '</0>', '<1/>']],
    ['{count, plural, one {# item of {name}} other {# items}}', ['count', 'name']],
    ['{gender, select, male {{a}} female {{b}} other {{c}}}', ['gender', 'a', 'b', 'c']],
    ["'{'不是佔位符'}'", []],
    ['{n, number}', ['n']],
    ['{n, plural, offset:1 =0 {沒有} other {# 個}}', ['n']],
  ])('%s', (message, expected) => {
    // Arrange & Act
    const result = [...placeholdersOf(message)].toSorted();

    // Assert
    expect(result).toEqual([...expected].toSorted());
  });

  it('# 不算佔位符，不同語系的分支數量不同也不影響', () => {
    // Arrange
    const source = '{count, plural, one {# item} other {# items}}';
    const japanese = '{count, plural, other {#個}}';

    // Act & Assert
    expect(placeholdersOf(japanese)).toEqual(placeholdersOf(source));
  });
});

describe('語系檔的內容', () => {
  it('每一句都有翻譯、佔位符一致、同步時沒有問題', () => {
    // Arrange
    const catalogs = {
      'zh-Hant': { a: entry('甲 {x}', ''), b: entry('乙', '') },
      en: { a: entry('甲 {x}', 'A {x}'), b: entry('乙', 'B') },
    };

    // Act
    const issues = run(catalogs);

    // Assert
    expect(issues).toEqual([]);
  });

  it('空的翻譯與 fuzzy 都擋下，原文與擬語系不檢查翻譯', () => {
    // Arrange
    const catalogs = {
      'zh-Hant': { a: entry('甲', ''), b: entry('乙', '') },
      pseudo: { a: entry('甲', ''), b: entry('乙', '') },
      en: { a: entry('甲', ''), b: entry('乙', 'B', { extra: { flags: ['fuzzy'] } }) },
    };

    // Act
    const issues = run(catalogs);

    // Assert
    expect(issues).toEqual([
      { locale: 'en', id: 'a', message: '甲', reason: '沒有翻譯' },
      { locale: 'en', id: 'b', message: '乙', reason: '標了 fuzzy（要有人確認翻譯）' },
    ]);
  });

  it.each([
    ['字串', 'pseudo'],
    ['Lingui 6 的陣列形狀', [{ locale: 'pseudo', options: {} }]],
    ['字串的陣列', ['pseudo']],
  ])('擬語系的設定是%s時，擬語系照樣不檢查翻譯', (_name, pseudoLocale) => {
    // Arrange
    const catalogs = { 'zh-Hant': { a: entry('甲', '') }, pseudo: { a: entry('甲', '') } };

    // Act
    const issues = checkCatalogs({ extractedIds: new Set(['a']), catalogs, sourceLocale: 'zh-Hant', pseudoLocale });

    // Assert
    expect(issues).toEqual([]);
  });

  it('佔位符少了、多了或換了名字都擋下', () => {
    // Arrange
    const catalogs = {
      'zh-Hant': { a: entry('{x} 個', ''), b: entry('<0>點</0>', '') },
      en: { a: entry('{x} 個', '{y} items'), b: entry('<0>點</0>', 'click') },
    };

    // Act
    const issues = run(catalogs);

    // Assert
    expect(issues.map((issue) => [issue.id, issue.reason])).toEqual([
      ['a', '佔位符不一致：原文有 {x}，翻譯有 {y}'],
      ['b', '佔位符不一致：原文有 <0>、</0>，翻譯有 （無）'],
    ]);
  });

  it('語系檔缺了程式裡的句子、或留著程式已經不用的，每個語系都要擋', () => {
    // Arrange
    const catalogs = {
      'zh-Hant': { a: entry('甲', '') },
      en: { a: entry('甲', 'A'), b: entry('乙', 'B'), c: entry('丙', 'C') },
    };

    // Act
    const issues = run(catalogs);

    // Assert
    expect(issues).toEqual([
      { locale: 'zh-Hant', id: 'b', message: undefined, reason: '程式裡有這一句，語系檔沒有（跑 npm run i18n:extract）' },
      { locale: 'en', id: 'c', message: '丙', reason: '語系檔有這一句，程式已經不用了（跑 npm run i18n:extract）' },
    ]);
  });

  it('過時的條目算程式已經不用；程式還在用的那一句若只剩過時的條目，算缺', () => {
    // Arrange
    const catalogs = { 'zh-Hant': { a: entry('甲', '', { obsolete: true }), b: entry('乙', '', { obsolete: true }) } };

    // Act
    const issues = run(catalogs, new Set(['a']));

    // Assert
    expect(issues.map((issue) => [issue.id, issue.reason])).toEqual([
      ['a', '程式裡有這一句，語系檔沒有（跑 npm run i18n:extract）'],
      ['b', '語系檔有這一句，程式已經不用了（跑 npm run i18n:extract）'],
    ]);
  });

  it.each(['en', 'fr', 'de', 'es', 'ko'])('%s 的翻譯含漢字就擋下（譯文是貼上原文）', (locale) => {
    // Arrange
    const catalogs = { 'zh-Hant': { a: entry('儲存', '') }, [locale]: { a: entry('儲存', '儲存') } };

    // Act
    const issues = run(catalogs, new Set(['a']));

    // Assert
    expect(issues).toEqual([{ locale, id: 'a', message: '儲存', reason: '翻譯裡有漢字（可能是貼上原文）' }]);
  });

  it.each(['ja', 'zh-Hans'])('%s 的翻譯本來就會用漢字，不套用這條', (locale) => {
    // Arrange
    const catalogs = { 'zh-Hant': { a: entry('儲存', '') }, [locale]: { a: entry('儲存', '保存') } };

    // Act
    const issues = run(catalogs, new Set(['a']));

    // Assert
    expect(issues).toEqual([]);
  });
});

describe('原文的佔位符要具名', () => {
  it('{0} 這種位置佔位符在原文裡就擋下（譯者看不出是什麼），只報一次、不分語系', () => {
    // Arrange
    const catalogs = { 'zh-Hant': { a: entry('項目 {0} 的 {name}', '') }, en: { a: entry('項目 {0} 的 {name}', 'Item {0} of {name}') } };
    const messages = new Map([['a', '項目 {0} 的 {name}']]);

    // Act
    const issues = checkCatalogs({ extractedIds: new Set(['a']), extractedMessages: messages, catalogs, sourceLocale: 'zh-Hant', pseudoLocale: 'pseudo' });

    // Assert
    expect(issues).toEqual([
      { locale: 'zh-Hant', id: 'a', message: '項目 {0} 的 {name}', reason: '原文用了位置佔位符 {0}：取成區域變數或用 ph({ 名稱: … })' },
    ]);
  });
});

describe('translationProblem', () => {
  it.each([
    ['en', '項目 {itemKey}', 'Item {itemKey}', null],
    ['en', '項目 {itemKey}', 'Item {key}', '佔位符不一致：原文有 {itemKey}，翻譯有 {key}'],
    ['fr', '刪除 {name}', "Supprimer l'{name}", '佔位符不一致：原文有 {name}，翻譯有 （無）'],
    ['de', '儲存', '儲存', '翻譯裡有漢字（可能是貼上原文）'],
    ['ja', '儲存', '保存', null],
    ['en', '儲存', ' ', '沒有翻譯'],
    [
      'en',
      '{count} 個檔案',
      '{count, plural, one {# file} other {# files}}',
      '分支裡用了 #：傳進來的數量常是格式化過的字串，# 會再格式化一次變成 NaN，改寫成 {變數}',
    ],
    ['es', '{month} 月', '{month, select, 1 {enero} other {#}}', '分支裡用了 #：傳進來的數量常是格式化過的字串，# 會再格式化一次變成 NaN，改寫成 {變數}'],
    ['en', '{count} 個檔案', '{count, plural, one {{count} file} other {{count} files}}', null],
    ['en', '第 {number} 號', 'Issue #{number}', null],
    ['en', '{count} 個', "{count, plural, one {'#'{count}} other {'#'{count}}}", null],
  ])('%s：「%s」→「%s」', (locale, message, translation, expected) => {
    // Arrange & Act
    const result = translationProblem(locale, message, translation);

    // Assert
    expect(result).toBe(expected);
  });
});
