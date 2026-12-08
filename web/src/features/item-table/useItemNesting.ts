import { useCallback, useState } from 'react';

/** 專案表格的「下層項目收在上層項目底下」：要不要收、哪些上層展開了（docs/design/07-components.md 7.1「下層項目」）。 */
export interface ItemNesting {
  /** 收在上層底下。「顯示的欄位」裡的選項，和顯示的欄位一樣以專案為鍵記在這個瀏覽器。 */
  readonly isNested: boolean;
  readonly setNested: (isNested: boolean) => void;
  /** 展開的上層的編號。只記在這一次開著的頁面（換檢視再回來還在），不存：重新整理回到全部收起來。 */
  readonly expanded: ReadonlySet<string>;
  readonly toggle: (itemKey: string) => void;
  /** 展開這幾個上層（旁邊的面板開著的項目要看得到）。都已經展開就不換狀態。 */
  readonly reveal: (itemKeys: readonly string[]) => void;
}

const STORAGE_PREFIX = 'item-table.nesting.';

const NOTHING_EXPANDED: ReadonlySet<string> = new Set();

// localStorage 可能被停用（私密瀏覽、政策）或內容被改壞；讀不到就當成沒有設定（每個項目各一列，和原本一樣）。
function read(projectKey: string): boolean {
  try {
    return localStorage.getItem(STORAGE_PREFIX + projectKey) === 'true';
  } catch {
    return false;
  }
}

function write(projectKey: string, isNested: boolean): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + projectKey, String(isNested));
  } catch {
    // 存不了只是下次要重新勾，不必打斷使用者。
  }
}

function toggled(expanded: ReadonlySet<string>, itemKey: string): ReadonlySet<string> {
  return expanded.has(itemKey) ? new Set([...expanded].filter((key) => key !== itemKey)) : new Set([...expanded, itemKey]);
}

export function useItemNesting(projectKey: string): ItemNesting {
  const [isNested, setIsNested] = useState(() => read(projectKey));
  const [expanded, setExpanded] = useState(NOTHING_EXPANDED);

  const setNested = useCallback(
    (next: boolean) => {
      setIsNested(next);
      write(projectKey, next);
    },
    [projectKey],
  );
  const toggle = useCallback((itemKey: string) => {
    setExpanded((current) => toggled(current, itemKey));
  }, []);
  const reveal = useCallback((itemKeys: readonly string[]) => {
    setExpanded((current) => (itemKeys.every((key) => current.has(key)) ? current : new Set([...current, ...itemKeys])));
  }, []);

  return { isNested, setNested, expanded, toggle, reveal };
}
