import { describe, expect, it } from 'vitest';
import { filterKeys, joinFilterKeys, knownFilterKeys, matchesFilterKeys, toggleFilterKey } from './filterKeys';

describe('類型與狀態條件的 key 清單', () => {
  it('一個 key 就是它自己；逗號隔開的是好幾個；空的與重複的略過', () => {
    // Arrange
    const values = [null, 'task', 'requirement,change_request', ' a , ,b,a '];

    // Act
    const parsed = values.map(filterKeys);

    // Assert
    expect(parsed).toEqual([[], ['task'], ['requirement', 'change_request'], ['a', 'b']]);
  });

  it('寫回時一個都沒有是 null，一個時和以前的寫法一樣', () => {
    // Arrange
    const lists = [[], ['task'], ['a', 'b', 'a']];

    // Act
    const joined = lists.map(joinFilterKeys);

    // Assert
    expect(joined).toEqual([null, 'task', 'a,b']);
  });

  it('沒有條件時每個 key 都符合；有條件時只有清單裡的符合', () => {
    // Arrange
    const value = 'a,b';

    // Act
    const results = [matchesFilterKeys(null, 'x'), matchesFilterKeys(value, 'b'), matchesFilterKeys(value, 'c')];

    // Assert
    expect(results).toEqual([true, true, false]);
  });

  it('勾選照選項的順序排，取消最後一個回到沒有條件', () => {
    // Arrange
    const order = ['a', 'b', 'c'];

    // Act
    const added = toggleFilterKey('c', 'a', order);
    const removed = toggleFilterKey('a,c', 'a', order);
    const cleared = toggleFilterKey('a', 'a', order);

    // Assert
    expect([added, removed, cleared]).toEqual(['a,c', 'c', null]);
  });

  it('只留認得的 key', () => {
    // Arrange
    const known = ['a', 'b'];

    // Act
    const kept = [knownFilterKeys('a,gone', known), knownFilterKeys('gone', known), knownFilterKeys(null, known)];

    // Assert
    expect(kept).toEqual(['a', null, null]);
  });
});
