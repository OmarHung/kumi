import { t } from '@lingui/core/macro';
import type { Member } from '../api/types';

/** 已不在組織的人，伺服器給的替代名稱（`PeopleNames.Unknown`），兩邊要一致。 */
// i18n-ignore：伺服器給的替代名稱（階段 2 才搬進語系檔），要和 PeopleNames.Unknown 逐字相同
export const LEFT_ORGANIZATION_NAME = '（已不在組織）';

/** 已不在組織：名稱本身已經說了原因，所以不再加「已停用」。 */
export function hasLeftOrganization(member: Pick<Member, 'displayName'>): boolean {
  return member.displayName.startsWith(LEFT_ORGANIZATION_NAME);
}

/** 能被選成新值的成員：停用的人（和已不在組織的人）不列，既有的值另外照顯示規則處理。 */
export function selectableMembers(members: readonly Member[]): readonly Member[] {
  return members.filter((member) => !member.disabled);
}

/** 顯示用的名稱：停用的人後面加「（已停用）」，看得出為什麼選不到他；已不在組織的不重複加。 */
export function memberDisplayName(member: Pick<Member, 'displayName' | 'disabled'>): string {
  const name = member.displayName;
  return member.disabled && !hasLeftOrganization(member) ? t`${name}（已停用）` : name;
}
