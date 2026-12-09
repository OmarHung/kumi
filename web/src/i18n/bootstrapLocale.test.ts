import { describe, expect, it, vi } from 'vitest';
import type { ErrorReporter } from '../lib/errorReporting';
import { bootstrapLocale } from './bootstrapLocale';

function reporter(): ErrorReporter {
  return { report: vi.fn(), reportMessage: vi.fn() };
}

describe('bootstrapLocale', () => {
  it('語系檔載入成功時就用選出來的語系', async () => {
    // Arrange
    const apply = vi.fn().mockResolvedValue(undefined);
    const errors = reporter();

    // Act
    await bootstrapLocale({ initial: 'ja', apply, reporter: errors });

    // Assert
    expect(apply).toHaveBeenCalledExactlyOnceWith('ja');
    expect(errors.report).not.toHaveBeenCalled();
  });

  it('語系檔載不到時改載原文（繁中）並回報', async () => {
    // Arrange
    const failure = new Error('chunk 載入失敗');
    const apply = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce(undefined);
    const errors = reporter();

    // Act
    await bootstrapLocale({ initial: 'ja', apply, reporter: errors });

    // Assert
    expect(apply.mock.calls).toEqual([['ja'], ['zh-Hant']]);
    expect(errors.report).toHaveBeenCalledWith('error', failure);
  });

  it('連原文也載不到時照樣完成（不丟例外），兩次失敗都回報', async () => {
    // Arrange
    const apply = vi.fn().mockRejectedValue(new Error('offline'));
    const errors = reporter();

    // Act & Assert
    await expect(bootstrapLocale({ initial: 'en', apply, reporter: errors })).resolves.toBeUndefined();
    expect(errors.report).toHaveBeenCalledTimes(2);
  });

  it('本來就是原文而載入失敗時不重試同一份，只回報一次', async () => {
    // Arrange
    const apply = vi.fn().mockRejectedValue(new Error('offline'));
    const errors = reporter();

    // Act
    await bootstrapLocale({ initial: 'zh-Hant', apply, reporter: errors });

    // Assert
    expect(apply).toHaveBeenCalledTimes(1);
    expect(errors.report).toHaveBeenCalledTimes(1);
  });
});
