/**
 * 讓瀏覽器下載一個網址（伺服器回附件，檔名由 Content-Disposition 決定）。同網域、帶 Cookie，
 * 用暫時的連結代按：不開新分頁，頁面上的草稿也不會被換掉。
 */
export function downloadFromUrl(url: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = '';
  link.click();
}
