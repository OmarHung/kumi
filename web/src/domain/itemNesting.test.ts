import { describe, expect, it } from 'vitest';
import { agyItem } from '../test/fixtures';
import { ancestorKeys, nestItems, type NestedRow } from './itemNesting';

const NOTHING_EXPANDED: ReadonlySet<string> = new Set();

function summary(rows: readonly NestedRow[]) {
  return rows.map((row) => ({ key: row.item.key, depth: row.depth, childCount: row.childCount, isExpanded: row.isExpanded }));
}

const requirement = agyItem({ number: 1, title: '官網需求' });
const design = agyItem({ number: 2, type: 'task', title: '版面設計', parentKey: 'AGY-1' });
const build = agyItem({ number: 3, type: 'task', title: '切版', parentKey: 'AGY-1' });
const other = agyItem({ number: 4, title: '另一個需求' });

describe('nestItems：下層項目收在上層底下', () => {
  it('沒有上下層時照原本的順序，每一列都在最上層', () => {
    // Arrange
    const items = [requirement, other];

    // Act
    const rows = nestItems(items, NOTHING_EXPANDED);

    // Assert
    expect(summary(rows)).toEqual([
      { key: 'AGY-1', depth: 0, childCount: 0, isExpanded: false },
      { key: 'AGY-4', depth: 0, childCount: 0, isExpanded: false },
    ]);
  });

  it('上層沒有展開時下層不列出來，上層記著有幾個下層', () => {
    // Arrange
    const items = [requirement, design, build, other];

    // Act
    const rows = nestItems(items, NOTHING_EXPANDED);

    // Assert
    expect(summary(rows)).toEqual([
      { key: 'AGY-1', depth: 0, childCount: 2, isExpanded: false },
      { key: 'AGY-4', depth: 0, childCount: 0, isExpanded: false },
    ]);
  });

  it('展開的上層後面緊接著它的下層，照清單原本的順序；排在上層前面的下層也移到它後面', () => {
    // Arrange：照到期日排序時，下層可能排在上層前面。
    const items = [build, other, requirement, design];

    // Act
    const rows = nestItems(items, new Set(['AGY-1']));

    // Assert
    expect(summary(rows)).toEqual([
      { key: 'AGY-4', depth: 0, childCount: 0, isExpanded: false },
      { key: 'AGY-1', depth: 0, childCount: 2, isExpanded: true },
      { key: 'AGY-3', depth: 1, childCount: 0, isExpanded: false },
      { key: 'AGY-2', depth: 1, childCount: 0, isExpanded: false },
    ]);
  });

  it('上層不在載入的清單裡（被篩掉、還沒載入）時，下層留在自己的位置、當成最上層', () => {
    // Arrange
    const items = [design, other];

    // Act
    const rows = nestItems(items, NOTHING_EXPANDED);

    // Assert
    expect(summary(rows)).toEqual([
      { key: 'AGY-2', depth: 0, childCount: 0, isExpanded: false },
      { key: 'AGY-4', depth: 0, childCount: 0, isExpanded: false },
    ]);
  });

  it('好幾層時一層一層展開，孫項目要上兩層都展開才列出來', () => {
    // Arrange
    const subtask = agyItem({ number: 5, type: 'task', title: '首頁切版', parentKey: 'AGY-3' });
    const items = [requirement, design, build, subtask];

    // Act
    const onlyTop = nestItems(items, new Set(['AGY-1']));
    const both = nestItems(items, new Set(['AGY-1', 'AGY-3']));
    const onlyMiddle = nestItems(items, new Set(['AGY-3']));

    // Assert
    expect(summary(onlyTop).map((row) => row.key)).toEqual(['AGY-1', 'AGY-2', 'AGY-3']);
    expect(summary(both)).toEqual([
      { key: 'AGY-1', depth: 0, childCount: 2, isExpanded: true },
      { key: 'AGY-2', depth: 1, childCount: 0, isExpanded: false },
      { key: 'AGY-3', depth: 1, childCount: 1, isExpanded: true },
      { key: 'AGY-5', depth: 2, childCount: 0, isExpanded: false },
    ]);
    expect(summary(onlyMiddle).map((row) => row.key)).toEqual(['AGY-1']);
  });

  it('上下層的資料成環時每一個項目只列一次，不會轉不出來', () => {
    // Arrange：正常不會發生（後端擋），但讀到壞資料時畫面不能卡住。
    const first = agyItem({ number: 1, parentKey: 'AGY-2' });
    const second = agyItem({ number: 2, parentKey: 'AGY-1' });
    const self = agyItem({ number: 3, parentKey: 'AGY-3' });

    // Act
    const rows = nestItems([first, second, self], new Set(['AGY-1', 'AGY-2', 'AGY-3']));

    // Assert
    expect(summary(rows)).toEqual([
      { key: 'AGY-1', depth: 0, childCount: 1, isExpanded: true },
      { key: 'AGY-2', depth: 1, childCount: 0, isExpanded: false },
      { key: 'AGY-3', depth: 0, childCount: 0, isExpanded: false },
    ]);
  });

  it('展開的記憶裡有沒有下層的項目時不算展開', () => {
    // Act
    const rows = nestItems([other], new Set(['AGY-4']));

    // Assert
    expect(rows[0]?.isExpanded).toBe(false);
  });
});

describe('ancestorKeys：一個項目在載入的清單裡的上層', () => {
  it('由近到遠列出載入的上層，到最上層或上層沒載入就停', () => {
    // Arrange
    const subtask = agyItem({ number: 5, type: 'task', parentKey: 'AGY-3' });
    const items = [requirement, build, subtask];

    // Act & Assert
    expect(ancestorKeys(items, 'AGY-5')).toEqual(['AGY-3', 'AGY-1']);
    expect(ancestorKeys([build, subtask], 'AGY-5')).toEqual(['AGY-3']);
    expect(ancestorKeys(items, 'AGY-1')).toEqual([]);
    expect(ancestorKeys(items, 'AGY-99')).toEqual([]);
  });

  it('成環時停下來', () => {
    // Arrange
    const first = agyItem({ number: 1, parentKey: 'AGY-2' });
    const second = agyItem({ number: 2, parentKey: 'AGY-1' });

    // Act & Assert
    expect(ancestorKeys([first, second], 'AGY-1')).toEqual(['AGY-2']);
  });
});
