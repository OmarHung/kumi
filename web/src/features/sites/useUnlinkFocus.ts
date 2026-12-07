import { useEffect, useRef, useState, type RefObject } from 'react';

/** 取消連結的按鈕（標籤、列）帶這個屬性，值是它取消的那一個的鍵。 */
export const UNLINK_ATTRIBUTE = 'data-unlink';

type FocusTarget = RefObject<HTMLElement | null>;

interface Pending {
  /** 取消連結的是哪一個。 */
  readonly removed: string;
  /** 取消之前畫面上的順序裡，它前面與後面的那一個（有取消按鈕的）。 */
  readonly neighbors: readonly string[];
  /** 兩個鄰居都沒有時，依序嘗試的地方（「連結…」的控制項、區塊標題）。 */
  readonly fallbacks: readonly FocusTarget[];
}

function unlinkKeysIn(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll(`[${UNLINK_ATTRIBUTE}]`), (element) => element.getAttribute(UNLINK_ATTRIBUTE) ?? '');
}

function neighborsOf(keys: readonly string[], removed: string): string[] {
  const index = keys.indexOf(removed);
  if (index < 0) return [];
  return [keys[index - 1], keys[index + 1]].filter((key): key is string => key !== undefined);
}

function focusFirst(container: HTMLElement, pending: Pending): void {
  for (const key of pending.neighbors) {
    const button = Array.from(container.querySelectorAll<HTMLElement>(`[${UNLINK_ATTRIBUTE}]`)).find((element) => element.getAttribute(UNLINK_ATTRIBUTE) === key);
    if (button !== undefined) {
      button.focus();
      return;
    }
  }
  for (const target of pending.fallbacks) {
    if (target.current !== null) {
      target.current.focus();
      return;
    }
  }
}

/**
 * 取消連結成功之後焦點去哪：按下去的按鈕跟著那一列（那個標籤）一起不見，焦點會掉到頁面本體。
 * 依序是前一個、沒有就後一個的取消連結按鈕，再沒有就 fallbacks（「連結…」的控制項、區塊標題）。
 * begin 在按下去的當下呼叫（記下前後是誰，那時畫面還沒變），onSuccess 在成功時呼叫；
 * 列表真的少了那一個（快取是排程更新的，不一定和成功同一輪）才放焦點，失敗就什麼都不做。
 * containerRef 由呼叫端建立、掛在包住所有取消按鈕的元素上；keys 是畫面上現有的鍵。
 */
export function useUnlinkFocus(containerRef: RefObject<HTMLElement | null>, keys: readonly string[]) {
  const captured = useRef<Pending | null>(null);
  const armed = useRef<Pending | null>(null);
  const [tick, setTick] = useState(0);
  const signature = keys.join('\u0000');

  useEffect(() => {
    const pending = armed.current;
    const container = containerRef.current;
    if (pending === null || container === null || signature.split('\u0000').includes(pending.removed)) return;
    armed.current = null;
    focusFirst(container, pending);
  }, [containerRef, signature, tick]);

  return {
    begin: (removed: string, fallbacks: readonly FocusTarget[]) => {
      const container = containerRef.current;
      captured.current = { removed, neighbors: container === null ? [] : neighborsOf(unlinkKeysIn(container), removed), fallbacks };
    },
    onSuccess: () => {
      armed.current = captured.current;
      captured.current = null;
      setTick((value) => value + 1);
    },
  };
}
