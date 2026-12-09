import { t } from '@lingui/core/macro';
import { formatNumber } from '../../i18n/format';
import type { EditorMode } from '../../lib/editorMode';

/** 剩下的字數少於上限的這個比例時，才顯示「還可以輸入幾個字」；平常不必分心看。 */
const REMAINING_HINT_RATIO = 0.1;

export interface CountNote {
  readonly text: string;
  readonly isOver: boolean;
}

/** 字數的提示：接近上限時「還可以輸入 N 個字」，超過時「超過上限 N 個字」；離上限還遠就沒有。 */
export function countNoteOf(length: number, maxLength: number): CountNote | null {
  const remaining = maxLength - length;
  if (remaining < 0) {
    const overCount = formatNumber(-remaining);
    return { text: t`超過上限 ${overCount} 個字`, isOver: true };
  }
  if (remaining > maxLength * REMAINING_HINT_RATIO) return null;
  const remainingCount = formatNumber(remaining);
  return { text: t`還可以輸入 ${remainingCount} 個字`, isOver: false };
}

/** 留言與說明的格式提示（docs/DESIGN.md 7.4）：有成員可以提及時多說怎麼提及；Markdown 原文模式開頭改說在編輯原文。 */
export function formatHintOf(canMention: boolean, canAttach: boolean, mode: EditorMode = 'rich'): string {
  const parts = [mode === 'markdown' ? t`Markdown 原文` : t`支援 Markdown`, ...(canMention ? [t`輸入 @ 提及成員`] : []), ...(canAttach ? [t`可以貼上截圖，或把圖片與檔案拖進來`] : [])];
  return parts.join(t`；`);
}

/** 編輯器上 aria-describedby 的 id：提示、格式提示、剩餘字數、錯誤，順序和原本的文字框一樣。 */
export function describedByIds(id: string, hasCount: boolean, hasError: boolean): string {
  return [`${id}-hint`, `${id}-format`, hasCount ? `${id}-remaining` : '', hasError ? `${id}-error` : ''].filter((part) => part !== '').join(' ');
}
