import { t } from '@lingui/core/macro';
import type { Notification } from '../../api/types';
import { accountNoticeSentence } from './accountNoticeText';

/**
 * 一則通知的一句話。項目的通知前面接做的人的名字：「指派給你」「提及你」「留言了」「把狀態從「待辦」改成「審查中」」；
 * 帳號通知做事的就是你自己，整句自己說完：「建立了存取權杖「CI」（讀取項目），從 203.0.113.5」。
 */
export function notificationSentence(notification: Notification): string {
  switch (notification.kind) {
    case 'account_security':
      return accountNoticeSentence(notification.account);
    case 'assigned':
      return t`指派給你`;
    case 'mentioned':
      // 說明或留言裡的提及是同一種（合約的 kind 只有 mentioned），所以不說「在留言裡」。
      return t`提及你`;
    case 'commented':
      return t`留言了`;
    case 'replied':
      return t`回覆了你的留言`;
    case 'state_changed':
      return stateSentence(notification.fromStateName, notification.toStateName);
  }
}

function stateSentence(fromName: string | null, toName: string | null): string {
  if (fromName !== null && toName !== null) return t`把狀態從「${fromName}」改成「${toName}」`;
  return toName === null ? t`改了狀態` : t`把狀態改成「${toName}」`;
}

// 後端截斷摘要時可能剛好切在連結中間：「@[王小」「[設計稿](https://exa」。沒寫完的部分去掉，不要露出半截的符號。
const UNFINISHED_LINK = /@?\[[^\]]*(?:\]\([^)]*)?$/;
const MENTION_LINK = /@?\[([^\]]*)\]\(mention:[^)]*\)/g;
const ANY_LINK = /\[([^\]]*)\]\([^)]*\)/g;

/**
 * 摘要是說明或留言的開頭，寫的是 Markdown：收件匣只想看一行字，所以提及換成「@名稱」、連結只留文字、換行縮成空白
 * （其他的符號照原樣，不嘗試把整段 Markdown 排好）。沒有內容回 null。
 */
export function plainExcerpt(excerpt: string | null): string | null {
  if (excerpt === null) return null;
  const text = excerpt
    .replace(UNFINISHED_LINK, '')
    .replace(MENTION_LINK, (_whole, name: string) => `@${name}`)
    .replace(ANY_LINK, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return text === '' ? null : text;
}

/** 一句完整的標題（報讀、提示的第一行）：項目的通知前面接做事的人，帳號通知不接。 */
export function notificationHeadline(notification: Notification): string {
  const sentence = notificationSentence(notification);
  if (notification.kind === 'account_security') return sentence;
  const actorName = notification.actor.displayName;
  return t`${actorName} ${sentence}`;
}

/** 通知列與提示的摘要：換成純文字之後，留言被編輯過就在後面加「（已編輯）」（摘要已換成編輯後的內容）。沒有內容回 null。 */
export function notificationExcerpt(notification: Notification): string | null {
  const text = plainExcerpt(notification.excerpt);
  return text !== null && notification.edited ? t`${text}（已編輯）` : text;
}
