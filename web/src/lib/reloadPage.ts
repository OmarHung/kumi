/** 重新載入整個頁面（升級之後換成新版的網頁）。獨立成一個函式，測試才換得掉。 */
export function reloadPage(): void {
  window.location.reload();
}
