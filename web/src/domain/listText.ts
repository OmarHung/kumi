import { t } from '@lingui/core/macro';

// 串接清單與句子用的分隔符號：每一種只有一句翻譯，各語言自己選（繁中「、」，英文「, 」）。
// 不用 Intl.ListFormat：繁中的最後一項前面會變成「和」，名稱本身也常帶「和」字，讀起來會混在一起。

/** 名稱、欄位、編號這類短項目之間。 */
export function listSeparator(): string {
  return t({ message: '、', comment: '清單裡短項目（名稱、欄位、編號）之間的分隔符號；英文用「, 」，日文用「、」' });
}

/** 一句話裡的幾段說明之間。 */
export function clauseSeparator(): string {
  return t({ message: '；', comment: '一句話裡幾段說明之間的分隔符號；英文用「; 」' });
}

/** 幾句完整的話之間（多半給報讀軟體念）。 */
export function sentenceSeparator(): string {
  return t({ message: '。', comment: '幾句完整的話之間的分隔符號，也用在一句話的結尾；英文用「. 」' });
}

/** 「低／中／高」這類並列的選項或別名之間。 */
export function choiceSeparator(): string {
  return t({ message: '／', comment: '並列的選項或別名之間的分隔符號；英文用「 / 」' });
}

/** 直接接在前一段文字後面、用括號補充的名稱：「從「待辦」到「完成」（開發流程）」。英文這類要在括號前空一格。 */
export function parenthesizedSuffix(name: string): string {
  return t({
    message: `（${name}）`,
    context: '接在前一段文字後面的補充',
    comment: '直接接在前一段文字後面，程式不會另外加空格；英文、法文、德文、西文用「 ({name})」（括號前空一格）',
  });
}

/** 一句完整的話（已經有句號）後面接另一句：中日照原樣，英法德西韓在句與句之間空一格。 */
function followedBy(first: string, second: string): string {
  return t({
    message: `${first}${second}`,
    context: '一句完整的話後面接另一句',
    comment: '兩句都已經有句號；英文、法文、德文、西文、韓文在中間空一格：「{first} {second}」；簡中、日文照原樣',
  });
}

/** 幾句各自完整的話接成一段（空的略過）；不要用 join('')，英文會變成「Saved.Signed out」。 */
export function joinFullSentences(items: readonly string[]): string {
  return items.filter((item) => item !== '').reduce((joined, item) => (joined === '' ? item : followedBy(joined, item)), '');
}

export function joinNames(items: readonly string[]): string {
  return items.join(listSeparator());
}

export function joinParts(items: readonly string[]): string {
  return items.join(clauseSeparator());
}

export function joinSentences(items: readonly string[]): string {
  return items.join(sentenceSeparator());
}

export function joinChoices(items: readonly string[]): string {
  return items.join(choiceSeparator());
}
