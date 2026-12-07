import { describe, expect, it } from 'vitest';
import type { ItemColumnMeta } from './columns';
import { measuredColumnsOf } from './itemColumnWidths';

function columnOf(id: string, meta: ItemColumnMeta) {
  return { id, meta };
}

describe('照內容量預設寬度的欄', () => {
  it('固定欄與內容要另外讀的欄（網站）不量：量的當下格子還是空的，量出來只剩標題寬', () => {
    // Arrange
    const columns = [
      columnOf('key', { label: '編號', pin: 'key' }),
      columnOf('state', { label: '狀態' }),
      columnOf('sites', { label: '網站', width: 'text', isMeasured: false }),
      columnOf('priority', { label: '優先度', width: 'short' }),
    ];

    // Act
    const measured = measuredColumnsOf(columns);

    // Assert
    expect(measured.map((column) => [column.id, column.index])).toEqual([
      ['state', 1],
      ['priority', 3],
    ]);
  });
});
