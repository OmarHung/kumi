import { t } from '@lingui/core/macro';

/*
 * 圖示列（一格 4rem）與手機分頁列（一格約 78px）上的名稱。完整的名稱在一些語言放不下（德文的 Wissensdatenbank、
 * 西文的 Bandeja de entrada、日文的 AI アシスタント），所以和側欄、頁面標題的同一個字用 context 分開，讓譯者寫短的說法。
 * 看得到的字就是無障礙名稱（不另外加 aria-label）：語音操作的人照畫面上的字唸就點得到。
 */

export function myWorkNavLabel(): string {
  return t({ message: '我的工作', context: '圖示列與手機分頁列', comment: '一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）：放不下時寫短一點的說法' });
}

export function projectsNavLabel(): string {
  return t({ message: '專案', context: '圖示列與手機分頁列', comment: '一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）：放不下時寫短一點的說法' });
}

export function knowledgeNavLabel(): string {
  return t({ message: '知識庫', context: '圖示列與手機分頁列', comment: '一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）：放不下時寫短一點的說法' });
}

export function inboxNavLabel(): string {
  return t({ message: '收件匣', context: '圖示列與手機分頁列', comment: '一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）：放不下時寫短一點的說法' });
}

export function searchNavLabel(): string {
  return t({ message: '搜尋', context: '圖示列與手機分頁列', comment: '圖示列的按鈕，打開搜尋或跳到。一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）' });
}

export function assistantNavLabel(): string {
  return t({ message: 'AI 助理', context: '圖示列與手機分頁列', comment: '一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）：放不下時寫短一點的說法' });
}

export function settingsNavLabel(): string {
  return t({ message: '設定', context: '圖示列與手機分頁列', comment: '設定中心的入口。一格只有 64px 寬（12px 的字，約 9 個英文字母或 5 個全形字）' });
}
