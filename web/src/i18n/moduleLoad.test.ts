import type * as LinguiCore from '@lingui/core';
import { expect, it, vi } from 'vitest';

// 模組層級不能讀翻譯：main.tsx 先載入語系檔、啟用語系才渲染，模組在那之前就載入了，讀了會丟例外、整頁空白。
// 一般的測試抓不到（test/setup.ts 一開始就啟用繁中），這裡換成一個還沒啟用的 i18n，把每個模組重新載入一次。
const modules = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**', '!/src/**/*TestKit*.{ts,tsx}', '!/src/**/*.d.ts', '!/src/main.tsx']);

const MODULE_LOAD_TIMEOUT_MS = 600_000;

function firstLine(error: unknown): string {
  return error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * 開發模式的 Fast Refresh 在 .tsx 載入完會逐一讀匯出的一般物件的每個屬性（判斷是不是一組元件），
 * 匯出帶 getter 的物件，getter 就在語系啟用前被呼叫。照它的做法讀一遍。
 */
function readExportsLikeFastRefresh(exports: Record<string, unknown>): void {
  for (const value of Object.values(exports)) {
    if (!isPlainObject(value)) continue;
    // Object.values 會呼叫每個可列舉屬性的 getter，和 Fast Refresh 逐一讀屬性的效果一樣。
    Object.values(value);
  }
}

it(
  '每個模組都能在還沒啟用語系時載入（模組層級沒有讀翻譯，.tsx 匯出的物件也沒有 getter 讀翻譯）',
  async () => {
    // Arrange
    vi.resetModules();
    vi.doMock('@lingui/core', async (importOriginal) => {
      const actual = await importOriginal<typeof LinguiCore>();
      return { ...actual, i18n: actual.setupI18n() };
    });
    const failures: string[] = [];

    // Act
    for (const [path, load] of Object.entries(modules)) {
      try {
        const exports = (await load()) as Record<string, unknown>;
        if (path.endsWith('.tsx')) readExportsLikeFastRefresh(exports);
      } catch (error) {
        failures.push(`${path}：${firstLine(error)}`);
      }
    }

    // Assert
    expect(Object.keys(modules).length).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  },
  MODULE_LOAD_TIMEOUT_MS,
);
