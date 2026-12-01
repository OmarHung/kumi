/**
 * 類型與狀態的條件可以選好幾個：網址、存的檢視與 ItemFilters 裡都是同一個字串，key 用逗號隔開
 * （`type=requirement,change_request`）。藍圖的 key 只有小寫字母、數字與底線，逗號不會和 key 混在一起。
 * 只選一個時就是那個 key，和以前的網址、以前存的檢視完全一樣。
 */
const SEPARATOR = ',';

/** 條件裡的每一個 key，照寫的順序，去掉空的與重複的；沒有條件是空陣列。 */
export function filterKeys(value: string | null | undefined): readonly string[] {
  const keys = (value ?? '').split(SEPARATOR).map((key) => key.trim()).filter((key) => key !== '');
  return keys.filter((key, index) => keys.indexOf(key) === index);
}

/** 寫回條件：一個都沒有是 null（不篩）。 */
export function joinFilterKeys(keys: readonly string[]): string | null {
  const unique = keys.filter((key, index) => key !== '' && keys.indexOf(key) === index);
  return unique.length === 0 ? null : unique.join(SEPARATOR);
}

/** 條件有沒有包含這個 key；沒有條件時全部都算。 */
export function matchesFilterKeys(value: string | null | undefined, key: string): boolean {
  const keys = filterKeys(value);
  return keys.length === 0 || keys.includes(key);
}

/** 勾或取消一個 key；`order` 是選項的順序，結果照它排（先勾哪個不影響網址，同一組選擇只有一種寫法）。 */
export function toggleFilterKey(value: string | null, key: string, order: readonly string[]): string | null {
  const current = filterKeys(value);
  const next = current.includes(key) ? current.filter((candidate) => candidate !== key) : [...current, key];
  const rank = (candidate: string) => {
    const index = order.indexOf(candidate);
    return index === -1 ? order.length : index;
  };
  return joinFilterKeys([...next].sort((a, b) => rank(a) - rank(b)));
}

/** 只留 `known` 裡有的 key（藍圖改了以後，舊網址與舊檢視裡不在的略過）。 */
export function knownFilterKeys(value: string | null, known: readonly string[]): string | null {
  return joinFilterKeys(filterKeys(value).filter((key) => known.includes(key)));
}
