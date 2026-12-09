import { t } from '@lingui/core/macro';
import type { MemberChange, ReplyTarget } from '../../api/aiTypes';
import { formatInstant } from '../../domain/time';
import { joinNames } from '../../domain/listText';

/** 已處理的建議共用的幾句。時間有的話接在後面（decidedAt 是 ISO 時間，沒有就不寫）。 */

/** 「已略過 · 12/09 10:30」。 */
export function dismissedText(decidedAt: string | null): string {
  if (decidedAt === null) return t`已略過`;
  const when = formatInstant(decidedAt);
  return t`已略過 · ${when}`;
}

/** 「已套用 · 12/09 10:30」。 */
export function appliedText(decidedAt: string | null): string {
  if (decidedAt === null) return t`已套用`;
  const when = formatInstant(decidedAt);
  return t`已套用 · ${when}`;
}

/** 建議的狀態已經被別的分頁處理過時，伺服器回的 409 對應的說明。 */
export function closedText(): string {
  return t`這份建議已經處理過了。`;
}

/** 一筆成員變動的說法：加入為 X、X → Y、移出專案；角色名稱是建立建議時的，沒有就用角色的 key。 */
export function memberChangeText(change: MemberChange): string {
  if (change.role === null) return t`移出專案`;
  const next = change.roleName ?? change.role;
  if (change.previousRole === null) return t`加入為 ${next}`;
  const previous = change.previousRoleName ?? change.previousRole;
  return t`${previous} → ${next}`;
}

/** 刪除建議上按鈕的字：「刪除」「刪除 3 個」。 */
export function deleteLabel(count: number): string {
  return count === 1 ? t({ message: '刪除', context: '按鈕' }) : t`刪除 ${count} 個`;
}

/** 看得見的字是「刪除」「刪除 3 個」，名稱再說清楚刪什麼（包含看得見的字）。 */
export function deleteAccessibleName(keys: readonly string[]): string {
  if (keys.length === 1) {
    const key = keys[0] ?? '';
    return t`刪除 ${key}`;
  }
  const count = keys.length;
  const names = joinNames(keys);
  return t`刪除 ${count} 個項目：${names}`;
}

/** 說明在建議之後被改過（409 item.description_conflict）。 */
export function descriptionConflictText(): string {
  return t`這個項目在建議之後被改過，請重新請助理建議。`;
}

/** 「回覆 某某：摘錄」：留言是回覆哪一則。 */
export function replyText(replyTo: ReplyTarget): string {
  const author = replyTo.authorName;
  const excerpt = replyTo.excerpt;
  return t`回覆 ${author}：${excerpt}`;
}

/** 專案的狀態：封存或使用中。 */
export function archivedStateText(isArchived: boolean): string {
  return isArchived ? t`已封存` : t`使用中`;
}

/** 「已建立 · 12/09 10:30」。 */
export function createdText(decidedAt: string | null): string {
  if (decidedAt === null) return t`已建立`;
  const when = formatInstant(decidedAt);
  return t`已建立 · ${when}`;
}
