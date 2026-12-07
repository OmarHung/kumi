import { describe, expect, it } from 'vitest';
import type { Member } from '../../../api/types';
import { disabledMember } from '../../../test/fixtures';
import { memberOptions } from './CoreCells';

const active: Member = { personId: 'a', displayName: '範例甲', role: 'editor', disabled: false };
const gone: Member = { ...disabledMember, personId: 'b', displayName: '範例乙' };

function labels(options: ReturnType<typeof memberOptions>): string[] {
  return options.map((option) => option.label);
}

describe('memberOptions', () => {
  it('不列停用的人', () => {
    // Arrange
    const members = [active, gone];

    // Act
    const options = memberOptions(members, '沒有負責人');

    // Assert
    expect(labels(options)).toEqual(['沒有負責人', '範例甲']);
  });

  it('目前的值是停用的人時接在最後，名稱加（已停用）', () => {
    // Arrange
    const current = { personId: 'b', displayName: '範例乙' };

    // Act
    const options = memberOptions([active, gone], '沒有負責人', current);

    // Assert
    expect(labels(options)).toEqual(['沒有負責人', '範例甲', '範例乙（已停用）']);
    expect(options.at(-1)?.value).toBe('b');
  });

  it('目前的值是已不在組織的人時，名稱不重複加（已停用）', () => {
    // Arrange
    const left: Member = { ...gone, displayName: '（已不在組織）' };
    const current = { personId: 'b', displayName: '（已不在組織）' };

    // Act
    const options = memberOptions([active, left], '沒有負責人', current);

    // Assert
    expect(labels(options)).toEqual(['沒有負責人', '範例甲', '（已不在組織）']);
  });

  it('目前的值是沒停用的成員時不重複列', () => {
    // Arrange
    const current = { personId: 'a', displayName: '範例甲' };

    // Act
    const options = memberOptions([active, gone], '沒有負責人', current);

    // Assert
    expect(labels(options)).toEqual(['沒有負責人', '範例甲']);
  });

  it('目前的值已經不是成員時照舊接在最後', () => {
    // Arrange
    const current = { personId: 'z', displayName: '範例丙' };

    // Act
    const options = memberOptions([active], '沒有負責人', current);

    // Assert
    expect(labels(options)).toEqual(['沒有負責人', '範例甲', '範例丙']);
  });
});
