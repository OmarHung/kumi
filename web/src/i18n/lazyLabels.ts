import { i18n, type MessageDescriptor } from '@lingui/core';

/**
 * 模組層級的標籤表（`Record<K, string>`）改成讀的時候才翻譯。
 * 檔案載入時還不知道語系，直接 `t` 會把原文凍結住；每個 key 做成 getter，讀的當下用目前的語系翻，
 * 呼叫的地方照舊 `LABELS[key]`、`Object.entries(LABELS)`，不用改。
 * 不要在模組層級展開或列舉它（那一刻就讀了），要在函式或元件裡讀。
 */
export function lazyLabels<K extends string>(descriptors: Readonly<Record<K, MessageDescriptor>>): Readonly<Record<K, string>> {
  const labels = {} as Record<K, string>;
  for (const key of Object.keys(descriptors) as K[]) {
    const descriptor = descriptors[key];
    Object.defineProperty(labels, key, { enumerable: true, get: () => i18n._(descriptor) });
  }
  return Object.freeze(labels);
}
