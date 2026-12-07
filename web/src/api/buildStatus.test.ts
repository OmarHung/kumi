import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { dismissStaleBuild, reportServerBuild, resetBuildStatusForTests, useStaleBuild } from './buildStatus';

const OWN = '0123456789abcdef';
const NEWER = 'fedcba9876543210';
const NEWEST = 'aaaaaaaaaaaaaaaa';

function setOwnBuild(content: string | null): void {
  document.head.querySelector('meta[name="kumi-build"]')?.remove();
  if (content === null) return;
  const meta = document.createElement('meta');
  meta.name = 'kumi-build';
  meta.content = content;
  document.head.append(meta);
}

describe('useStaleBuild', () => {
  beforeEach(() => {
    resetBuildStatusForTests();
    setOwnBuild(OWN);
  });
  afterEach(() => {
    setOwnBuild(null);
    resetBuildStatusForTests();
  });

  it('伺服器的編號和自己的一樣時不提示', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());

    // Act
    act(() => {
      reportServerBuild(OWN);
    });

    // Assert
    expect(result.current.isStale).toBe(false);
  });

  it('伺服器的編號不同時提示', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(result.current.isStale).toBe(true);
  });

  it.each([null, '', 'NOT-A-BUILD'])('回應沒有標頭或格式不合格（%j）不提示', (value) => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());

    // Act
    act(() => {
      reportServerBuild(value);
    });

    // Assert
    expect(result.current.isStale).toBe(false);
  });

  it('自己的頁面沒有編號（開發、測試）時整個不做', () => {
    // Arrange
    setOwnBuild(null);
    const { result } = renderHook(() => useStaleBuild());

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(result.current.isStale).toBe(false);
  });

  it('自己的編號格式不合格時整個不做', () => {
    // Arrange
    setOwnBuild('dev');
    const { result } = renderHook(() => useStaleBuild());

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(result.current.isStale).toBe(false);
  });

  it('按「稍後」之後，同一個伺服器編號不再提示', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    act(() => {
      dismissStaleBuild();
    });
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(result.current.isStale).toBe(false);
  });

  it('按了「稍後」之後伺服器又換了另一個編號，再提示一次', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());
    act(() => {
      reportServerBuild(NEWER);
    });
    act(() => {
      dismissStaleBuild();
    });

    // Act
    act(() => {
      reportServerBuild(NEWEST);
    });

    // Assert
    expect(result.current.isStale).toBe(true);
  });

  it('伺服器的編號又回到和自己一樣（退回上一版）時不再提示', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    act(() => {
      reportServerBuild(OWN);
    });

    // Assert
    expect(result.current.isStale).toBe(false);
  });

  it('退回和自己一樣之後，同一個編號再出現時（先前按過「稍後」）重新提示', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());
    act(() => {
      reportServerBuild(NEWER);
    });
    act(() => {
      dismissStaleBuild();
    });
    act(() => {
      reportServerBuild(OWN);
    });

    // Act
    act(() => {
      reportServerBuild(NEWER);
    });

    // Assert
    expect(result.current.isStale).toBe(true);
  });

  it('沒有標頭的回應不會蓋掉已經記下的編號', () => {
    // Arrange
    const { result } = renderHook(() => useStaleBuild());
    act(() => {
      reportServerBuild(NEWER);
    });

    // Act
    act(() => {
      reportServerBuild(null);
    });

    // Assert
    expect(result.current.isStale).toBe(true);
  });
});
