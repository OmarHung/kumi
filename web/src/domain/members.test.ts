import { describe, expect, it } from 'vitest';
import type { Member } from '../api/types';
import { DISABLED_SUFFIX, LEFT_ORGANIZATION_NAME, memberDisplayName, selectableMembers } from './members';

const active: Member = { personId: 'a', displayName: '範例甲', role: 'editor', disabled: false };
const gone: Member = { personId: 'b', displayName: '範例乙', role: 'editor', disabled: true };

describe('selectableMembers', () => {
  it('不列停用的人，順序照舊', () => {
    expect(selectableMembers([gone, active])).toEqual([active]);
  });
});

describe('memberDisplayName', () => {
  it('停用的人名稱後面加（已停用）', () => {
    expect(memberDisplayName(gone)).toBe(`範例乙${DISABLED_SUFFIX}`);
  });

  it('已不在組織的人不重複加（已停用）', () => {
    const left: Member = { ...gone, displayName: LEFT_ORGANIZATION_NAME };
    expect(memberDisplayName(left)).toBe(LEFT_ORGANIZATION_NAME);
  });

  it('沒停用的人照原名', () => {
    expect(memberDisplayName(active)).toBe('範例甲');
  });
});
