// Lingui 的 Vite 外掛在載入時把 .po 語系檔編譯成訊息表。
declare module '*.po' {
  import type { Messages } from '@lingui/core';
  export const messages: Messages;
}
