import { describe, expect, it } from 'vitest';
import { computeBuildId, isValidBuildId } from './buildId';

describe('computeBuildId', () => {
  it('回傳 16 碼小寫十六進位', async () => {
    // Act
    const id = await computeBuildId(['assets/index-abc.js', 'assets/index-abc.css']);

    // Assert
    expect(id).toMatch(/^[0-9a-f]{16}$/);
  });

  it('同樣的檔名永遠算出同一個已知的編號（SHA-256 前 16 碼）', async () => {
    // Act：期望值用 `printf 'assets/a-1.js\nassets/b-2.css\nindex.html' | shasum -a 256` 另外算出
    const id = await computeBuildId(['index.html', 'assets/b-2.css', 'assets/a-1.js']);

    // Assert
    expect(id).toBe('d46e7a4b59335f1c');
  });

  it('檔名的順序不同、結果一樣', async () => {
    // Act
    const [first, second] = await Promise.all([
      computeBuildId(['b.js', 'a.js', 'c.css']),
      computeBuildId(['c.css', 'a.js', 'b.js']),
    ]);

    // Assert
    expect(first).toBe(second);
  });

  it('輸出檔名有一個不同，編號就不同', async () => {
    // Act
    const [first, second] = await Promise.all([
      computeBuildId(['assets/index-aaa.js']),
      computeBuildId(['assets/index-bbb.js']),
    ]);

    // Assert
    expect(first).not.toBe(second);
  });

  it('用 SHA-256 的前 16 碼（已知答案）', async () => {
    // Act：sha256("a.js\nb.js") 的前 16 碼
    const id = await computeBuildId(['b.js', 'a.js']);

    // Assert
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('a.js\nb.js'));
    const expected = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 16);
    expect(id).toBe(expected);
  });
});

describe('isValidBuildId', () => {
  it.each(['0123456789abcdef', 'ffffffffffffffff'])('%s 合格', (value) => {
    expect(isValidBuildId(value)).toBe(true);
  });

  it.each([null, undefined, '', '0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', 'zzzzzzzzzzzzzzzz', '0123456789abcdef\n'])(
    '%j 不合格',
    (value) => {
      expect(isValidBuildId(value)).toBe(false);
    },
  );
});
