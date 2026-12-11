import { useCallback, useEffect, useState } from 'react';
import { TARGET_HIGHLIGHT_MS } from '../../lib/targetHighlight';

/**
 * 今天那一格的 data-flash：每按一次「今天」在 a、b 之間交替，兩個 keyframes 內容一樣、名字不同，
 * 閃到一半再按，換了名字動畫才會重來（和點通知捲到留言的閃一下同一套，features/item-page/useCommentTarget.ts）。
 */
export type TodayFlash = 'a' | 'b';

/**
 * 按「今天」之後把今天那一格標出來一陣子：回傳現在的標記（沒有是 null）與按下時要呼叫的函式。
 * 狀態放在行事曆的外框，不放進網址：重新整理、上一頁不該再閃。時間一到就拿掉，之後換月再換回來時那一格重新掛上也不會再閃。
 * 計時器放在只看標記的 effect 裡、自己清：StrictMode 把 effect 掛上、清理、再掛上時才不會丟掉計時器。
 */
export function useTodayFlash(): readonly [TodayFlash | null, () => void] {
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (round === 0) return;
    const timer = window.setTimeout(() => {
      setRound(0);
    }, TARGET_HIGHLIGHT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [round]);

  const flash = useCallback(() => {
    setRound((previous) => previous + 1);
  }, []);

  if (round === 0) return [null, flash];
  return [round % 2 === 1 ? 'a' : 'b', flash];
}
