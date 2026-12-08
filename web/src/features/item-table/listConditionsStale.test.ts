import { describe, expect, it } from 'vitest';
import { smkItem } from '../../test/fixtures';
import { conditionsOf, dependsOnServer, touchesConditions } from './listConditions';

describe('停滯清單的條件（updatedBefore）', () => {
  it('從查詢鍵讀得到，而且算「由伺服器判斷」：前端不猜哪個項目該進這份清單', () => {
    // Arrange
    const key = ['project', 'SMK', 'items', { updatedBefore: '2026-11-12T08:30:00.000Z' }];

    // Act
    const conditions = conditionsOf(key);

    // Assert
    expect(conditions.updatedBefore).toBe('2026-11-12T08:30:00.000Z');
    expect(dependsOnServer(conditions)).toBe(true);
  });

  it('項目一改更新時間就變，視為動到清單的條件（改過的項目該離開停滯的清單）', () => {
    // Arrange
    const conditions = conditionsOf(['project', 'SMK', 'items', { updatedBefore: '2026-11-12T08:30:00.000Z' }]);
    const before = smkItem({ number: 1, updatedAt: '2026-10-01T00:00:00Z' });
    const after = { ...before, updatedAt: '2026-11-26T00:00:00Z' };

    // Act / Assert
    expect(touchesConditions(conditions, before, after)).toBe(true);
    expect(touchesConditions(conditions, before, before)).toBe(false);
  });
});

describe('網站清單的條件（site）', () => {
  it('從查詢鍵讀得到，算「由伺服器判斷」：項目連到哪個網站不在項目上，前端不猜', () => {
    // Arrange
    const projectKey = ['project', 'SMK', 'items', { site: 12 }];
    const myWorkKey = ['my-work', 'items', { site: 12 }];

    // Act / Assert
    expect(conditionsOf(projectKey).site).toBe(12);
    expect(dependsOnServer(conditionsOf(projectKey))).toBe(true);
    expect(conditionsOf(myWorkKey, 2).site).toBe(12);
    expect(dependsOnServer(conditionsOf(myWorkKey, 2))).toBe(true);
  });

  it('沒有網站條件的清單不受影響（也沒有「目前的週期」）', () => {
    // Arrange / Act
    const conditions = conditionsOf(['project', 'SMK', 'items', {}]);

    // Assert
    expect(conditions.site).toBeUndefined();
    expect(conditions.currentCycle).toBeUndefined();
    expect(dependsOnServer(conditions)).toBe(false);
  });
});

describe('「目前的週期」的條件（currentCycle，「我的工作」送 cycle=current）', () => {
  it('從查詢鍵讀得到，算「由伺服器判斷」：別的專案的週期瀏覽器不知道', () => {
    // Arrange
    const myWorkKey = ['my-work', 'items', { currentCycle: true }];

    // Act
    const conditions = conditionsOf(myWorkKey, 2);

    // Assert
    expect(conditions.currentCycle).toBe(true);
    expect(dependsOnServer(conditions)).toBe(true);
  });

  it('項目換了週期就算動到條件：行事曆、時間軸要重抓，不留在不該在的清單上', () => {
    // Arrange
    const conditions = conditionsOf(['my-work', 'items', { currentCycle: true }], 2);
    const before = smkItem({ number: 1, cycleId: '0190a000-0000-7000-8000-0000000000c1' });
    const after = { ...before, cycleId: null };

    // Act / Assert
    expect(touchesConditions(conditions, before, after)).toBe(true);
    expect(touchesConditions(conditions, before, before)).toBe(false);
  });
});
