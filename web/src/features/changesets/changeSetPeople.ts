import { t } from '@lingui/core/macro';
import type { ChangeSet } from '../../api/types';
import { formatInstant } from '../../domain/time';

/** 「範例成員 在 2026/11/15 10:00 提出」。 */
export function proposedText(changeSet: ChangeSet): string {
  const name = changeSet.proposedBy.displayName;
  const when = formatInstant(changeSet.proposedAt);
  return t`${name} 在 ${when} 提出`;
}

/** 決定的結果：誰在何時套用（第幾版）、放棄，或什麼時候過期。等待核准的是 null。 */
export function decidedText(changeSet: ChangeSet): string | null {
  const when = changeSet.decidedAt === null ? null : formatInstant(changeSet.decidedAt);
  const who = changeSet.decidedBy?.displayName ?? '';
  switch (changeSet.status) {
    case 'pending':
      return null;
    case 'applied': {
      const version = changeSet.appliedVersion;
      if (when === null) return t`${who} 套用`.trim();
      return (version === null ? t`${who} 在 ${when} 套用` : t`${who} 在 ${when} 套用，藍圖是第 ${version} 版`).trim();
    }
    case 'rejected':
      return (when === null ? t`${who} 放棄` : t`${who} 在 ${when} 放棄`).trim();
    case 'expired':
      return when === null ? t`過期` : t`在 ${when} 過期`;
  }
}
