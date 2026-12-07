/** index.html 裡的 <meta name="…"> 名稱；伺服器（WebBuildHeader）讀的也是這個。 */
export const BUILD_META_NAME = 'kumi-build';

/** 伺服器在 /v1 的每個回應帶的標頭，值是 index.html 的建置編號。 */
export const BUILD_HEADER = 'X-Kumi-Build';

const BUILD_ID_PATTERN = /^[0-9a-f]{16}$/;
const BUILD_ID_LENGTH = 16;
const HEX_RADIX = 16;

/** 伺服器與網頁都用同一個格式檢查：不合格的值一律當作沒有，免得任意內容流進標頭或畫面。 */
export function isValidBuildId(value: string | null | undefined): value is string {
  return value !== null && value !== undefined && BUILD_ID_PATTERN.test(value);
}

/**
 * 建置編號：所有輸出檔名排序後的 SHA-256 前 16 碼。輸出檔名帶內容的雜湊（Vite 的規則），
 * 任何一個檔案的內容變了檔名就變，所以編號跟著變；不用時間戳，同一份程式碼重建的編號才一樣。
 * 用 Web Crypto 而不是 node:crypto：這個專案的型別設定沒有 Node 的型別。
 */
export async function computeBuildId(fileNames: readonly string[]): Promise<string> {
  const text = [...fileNames].sort().join('\n');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(HEX_RADIX).padStart(2, '0')).join('');
  return hex.slice(0, BUILD_ID_LENGTH);
}
