import { useState } from 'react';

/** 寬螢幕的側欄收起來了沒有：個人的顯示偏好，記在這個瀏覽器（docs/DESIGN.md 8.3）。 */
export const SIDEBAR_STORAGE_KEY = 'shell.sidebar';

/** 寬螢幕側欄裡的專案清單收起來了沒有（docs/DESIGN.md 6.1）：和側欄本身分開記。 */
export const SIDEBAR_PROJECTS_STORAGE_KEY = 'shell.sidebarProjects';

const COLLAPSED = 'collapsed';

/** 讀不到（私密瀏覽、被擋下）或內容不認得時當成展開。 */
function readCollapsed(key: string): boolean {
  try {
    return localStorage.getItem(key) === COLLAPSED;
  } catch {
    return false;
  }
}

/** 展開就拿掉設定。寫不進去時這次照樣收起來，下次載入回到展開：只是個人偏好，不值得打斷使用者。 */
function saveCollapsed(key: string, isCollapsed: boolean): void {
  try {
    if (isCollapsed) {
      localStorage.setItem(key, COLLAPSED);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // 見上面的說明：寫不進去不算錯誤。
  }
}

export function readSidebarCollapsed(): boolean {
  return readCollapsed(SIDEBAR_STORAGE_KEY);
}

export function saveSidebarCollapsed(isCollapsed: boolean): void {
  saveCollapsed(SIDEBAR_STORAGE_KEY, isCollapsed);
}

/** 目前收起來了沒有，與切換的函式：切了就記住。 */
function useCollapsedPreference(key: string): readonly [boolean, () => void] {
  const [isCollapsed, setIsCollapsed] = useState(() => readCollapsed(key));
  const toggle = () => {
    const next = !isCollapsed;
    saveCollapsed(key, next);
    setIsCollapsed(next);
  };
  return [isCollapsed, toggle];
}

export function useSidebarCollapsed(): readonly [boolean, () => void] {
  return useCollapsedPreference(SIDEBAR_STORAGE_KEY);
}

export function useSidebarProjectsCollapsed(): readonly [boolean, () => void] {
  return useCollapsedPreference(SIDEBAR_PROJECTS_STORAGE_KEY);
}
