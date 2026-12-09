import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compareWithBaseline, countProject, evaluateProject, findChineseText, findModuleLevelMacros, isCheckedFile, listRemaining } from './check-source-text.mjs';

const FILE = 'src/features/example/Example.tsx';

function linesOf(source, path = FILE) {
  return findChineseText(path, source).map((found) => found.line);
}

describe('找出含中文的字串', () => {
  it('字串常值、樣板字串、JSX 文字與 JSX 屬性各算一處', () => {
    // Arrange
    const source = [
      "const a = '建立';",
      'const b = "刪除";',
      'const c = `儲存 ${x} 個`;',
      'const d = `純樣板`;',
      'const e = <p>內容</p>;',
      'const f = <input title="標題" />;',
    ].join('\n');

    // Act
    const lines = linesOf(source);

    // Assert
    expect(lines).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('沒有中文的字串、註解與空白的 JSX 文字不算', () => {
    // Arrange
    const source = ["// 註解裡的中文", "/** 文件註解 */", "const a = 'hello';", 'const b = <p>\n  <b>x</b>\n</p>;'].join('\n');

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toEqual([]);
  });

  it('只有全形分隔符號（、；。／）的字串也算：該用 listText 的分隔函式', () => {
    // Arrange
    const source = [
      "const a = names.join('、');",
      "const b = parts.join('；');",
      "const c = ['。', '／'];",
      "const d = '「」';",
      "const e = '、 ';",
    ].join('\n');

    // Act
    const lines = linesOf(source);

    // Assert
    expect(lines).toEqual([1, 2, 3, 3, 5]);
  });

  it('樣板字串只算一處，不管有幾段中文', () => {
    // Arrange
    const source = 'const a = `共 ${n} 個，其中 ${m} 個完成`;';

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toHaveLength(1);
  });

  it('包在 Lingui macro 裡的不算：t、msg、defineMessage 的樣板與呼叫', () => {
    // Arrange
    const source = [
      'const a = t`建立`;',
      "const b = t({ message: '刪除' });",
      'const c = msg`儲存`;',
      "const d = defineMessage({ message: '取消' });",
      'const e = t(i18n)`確定`;',
    ].join('\n');

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toEqual([]);
  });

  it('plural、select、selectOrdinal 底下的不算', () => {
    // Arrange
    const source = "const a = plural(n, { one: '一個', other: '很多個' });\nconst b = select(k, { a: '甲', other: '乙' });";

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toEqual([]);
  });

  it('Trans、Plural、Select 底下的文字與屬性都不算，旁邊的照算', () => {
    // Arrange
    const source = [
      "import { Plural, Trans } from '@lingui/react/macro';",
      'const a = (',
      '  <div>',
      '    <Trans>你好 <b>世界</b></Trans>',
      '    <Plural value={n} one="一個" other="很多個" />',
      '    <p>旁邊的字</p>',
      '  </div>',
      ');',
    ].join('\n');

    // Act
    const lines = linesOf(source);

    // Assert
    expect(lines).toEqual([6]);
  });

  it('同名但不是從 Lingui 匯入的元件（專案自己的 Select）底下的中文照算', () => {
    // Arrange
    const source = [
      "import { Select } from '../../components/Select/Select';",
      "import { Select as PickOne } from '@lingui/react/macro';",
      'const a = (',
      '  <div>',
      '    <Select aria-label="連結網站" display={<span>連結網站</span>} />',
      '    <PickOne value={kind} a="甲" other="乙" />',
      '  </div>',
      ');',
    ].join('\n');

    // Act
    const lines = linesOf(source);

    // Assert
    expect(lines).toEqual([5, 5]);
  });

  it('macro 外面的中文照算，就算同一行也有 macro', () => {
    // Arrange
    const source = "const a = [t`好`, '不好'];";

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toHaveLength(1);
  });

  it('回報的行號是中文所在那一行', () => {
    // Arrange
    const source = "const a = 1;\n\nconst b = '中文';";

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toEqual([{ line: 3, text: '中文' }]);
  });

  it('.ts 檔也看得懂，.tsx 的泛型箭頭函式不會誤判', () => {
    // Arrange
    const source = "export const label = <T,>(x: T) => '標籤';";

    // Act
    const found = findChineseText(FILE, source);

    // Assert
    expect(found).toHaveLength(1);
  });
});

describe('哪些檔案要檢查', () => {
  it.each([
    ['src/features/a/A.tsx', true],
    ['src/domain/b.ts', true],
    ['src/features/a/A.test.tsx', false],
    ['src/test/setup.ts', false],
    ['src/locales/en/messages.po', false],
    ['src/i18n/locales.ts', false],
    ['src/features/design/DesignPage.tsx', false],
    ['src/types.d.ts', false],
    ['src/features/a/A.module.css', false],
  ])('%s → %s', (path, expected) => {
    // Arrange & Act
    const result = isCheckedFile(path);

    // Assert
    expect(result).toBe(expected);
  });
});

describe('和基準比較', () => {
  it('數量沒變或變少都過', () => {
    // Arrange
    const baseline = { 'src/a.ts': 3, 'src/b.ts': 2 };
    const counts = new Map([['src/a.ts', 3], ['src/b.ts', 1]]);

    // Act
    const result = compareWithBaseline(counts, baseline);

    // Assert
    expect(result.excess).toEqual([]);
    expect(result.reduced).toEqual(['src/b.ts']);
  });

  it('數量變多或基準裡沒有的檔案出現中文就失敗', () => {
    // Arrange
    const baseline = { 'src/a.ts': 1 };
    const counts = new Map([['src/a.ts', 2], ['src/new.ts', 1]]);

    // Act
    const result = compareWithBaseline(counts, baseline);

    // Assert
    expect(result.excess).toEqual([
      { file: 'src/a.ts', count: 2, allowed: 1 },
      { file: 'src/new.ts', count: 1, allowed: 0 },
    ]);
  });

  it('基準裡的檔案已經沒有中文（或被刪了）也算變少', () => {
    // Arrange
    const baseline = { 'src/gone.ts': 4 };

    // Act
    const result = compareWithBaseline(new Map(), baseline);

    // Assert
    expect(result.reduced).toEqual(['src/gone.ts']);
  });
});

describe('掃描整個專案', () => {
  let root;
  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  });

  function write(path, content) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  it('每個檔案算一個數量，排除的路徑與沒有中文的檔案不出現', () => {
    // Arrange
    root = mkdtempSync(join(tmpdir(), 'source-text-'));
    write('src/a.tsx', "export const a = ['一', '二'];");
    write('src/b.ts', "export const b = 'ok';");
    write('src/c.test.ts', "export const c = '測試';");
    write('src/locales/en/x.ts', "export const d = '語系';");

    // Act
    const counts = countProject(root);

    // Assert
    expect([...counts.entries()]).toEqual([['src/a.tsx', 2]]);
  });

  describe('和基準比對的結論', () => {
    function project(baseline, files) {
      root = mkdtempSync(join(tmpdir(), 'source-text-'));
      write('scripts/i18n/source-text-baseline.json', JSON.stringify(baseline));
      for (const [path, content] of Object.entries(files)) write(path, content);
    }

    it('數量和基準一樣時通過', () => {
      // Arrange
      project({ 'src/a.ts': 1 }, { 'src/a.ts': "export const a = '一';" });

      // Act
      const result = evaluateProject(root);

      // Assert
      expect(result.status).toBe('ok');
    });

    it('比基準多時失敗，並列出超出的檔案', () => {
      // Arrange
      project({ 'src/a.ts': 1 }, { 'src/a.ts': "export const a = ['一', '二'];" });

      // Act
      const result = evaluateProject(root);

      // Assert
      expect(result.status).toBe('excess');
      expect(result.excess).toEqual([{ file: 'src/a.ts', count: 2, allowed: 1 }]);
    });

    it('比基準少時也失敗，基準要貼著現況才擋得住清掉幾處又加回幾處', () => {
      // Arrange
      project({ 'src/a.ts': 3 }, { 'src/a.ts': "export const a = '一';" });

      // Act
      const result = evaluateProject(root);

      // Assert
      expect(result.status).toBe('reduced');
      expect(result.reduced).toEqual(['src/a.ts']);
    });
  });
});

describe('i18n-ignore', () => {
  it('同一行或上一行的註解寫了 i18n-ignore 加原因的不算，JSX 的註解也認得', () => {
    // Arrange
    const source = [
      "const a = '建立'; // i18n-ignore：monday 的欄位名稱，是資料",
      '// i18n-ignore: 伺服器認的字串',
      "const b = '刪除';",
      "const c = '儲存';",
      'const d = (',
      '  <p>',
      '    {/* i18n-ignore：展示用的範例 */}',
      '    範例',
      '  </p>',
      ');',
    ].join('\n');

    // Act
    const lines = linesOf(source);

    // Assert
    expect(lines).toEqual([4]);
  });

  it('沒寫原因的 i18n-ignore 不算數', () => {
    // Arrange
    const source = ["const a = '建立'; // i18n-ignore", '// i18n-ignore：', "const b = '刪除';"].join('\n');

    // Act
    const lines = linesOf(source);

    // Assert
    expect(lines).toEqual([1, 3]);
  });
});

describe('模組層級的 macro', () => {
  it('不在任何函式裡呼叫 t、plural、select 會被找出來（載入時還不知道語系，會凍結原文）', () => {
    // Arrange
    const source = [
      "import { t, msg, plural } from '@lingui/core/macro';",
      'const a = t`建立`;',
      'const b = msg`刪除`;',
      "const c = { label: t({ message: '儲存' }) };",
      "const d = plural(n, { other: '# 個' });",
      'function e() { return t`取消`; }',
      'const f = () => t`關閉`;',
      'class G { method() { return t`開啟`; } }',
      'const h = { get label() { return t`確定`; } };',
    ].join('\n');

    // Act
    const lines = findModuleLevelMacros(FILE, source).map((found) => found.line);

    // Assert
    expect(lines).toEqual([2, 4, 5]);
  });
});

describe('--list', () => {
  let root;
  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
  });

  function write(path, content) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  it('只列指定的檔案與資料夾底下還沒包的中文與模組層級的 macro，不看基準', () => {
    // Arrange
    root = mkdtempSync(join(tmpdir(), 'source-text-'));
    write('src/features/a/A.tsx', "export const a = '一';\nexport const b = t`二`;");
    write('src/features/b/B.tsx', "export const c = '三';");
    write('src/domain/x.ts', "export const d = '四';");

    // Act
    const result = listRemaining(root, ['src/features/a', 'src/domain/x.ts']);

    // Assert
    expect(result).toEqual([
      { file: 'src/domain/x.ts', line: 1, text: '四', kind: 'text' },
      { file: 'src/features/a/A.tsx', line: 1, text: '一', kind: 'text' },
      { file: 'src/features/a/A.tsx', line: 2, text: 't`二`', kind: 'module-level' },
    ]);
  });
});
