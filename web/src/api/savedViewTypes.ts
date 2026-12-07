/** 儲存的檢視（個人的）：存起來的版面與條件，不複製資料。到期存的是「本週」這種相對的說法，不是日期。 */
export type SavedViewLayout = 'table' | 'board' | 'calendar' | 'timeline';

/** 和網址上的篩選同一套（domain/itemFilters.ts）；沒設的條件是 null。搜尋文字在 JSON 叫 q，和網址一樣。 */
export interface SavedViewQuery {
  readonly type: string | null;
  readonly state: string | null;
  readonly assignee: string | null;
  /** 只有專案的檢視用：`me` 或人員編號；null 是不限（舊的檢視也是）。 */
  readonly createdBy: string | null;
  /** 只有「我的工作」用：null 是我負責的（預設）、`created` 是我建立的。 */
  readonly mine: string | null;
  readonly q: string | null;
  /** `<欄位>:asc|desc`，和網址的 sort 一樣。 */
  readonly sort: string | null;
  readonly due: string | null;
  readonly priority: string | null;
  /** `current`（存「目前的」不存編號：過了一個週期，打開還是目前的那一個）、`none` 或週期編號。 */
  readonly cycle: string | null;
  /** `none` 或里程碑編號。 */
  readonly milestone: string | null;
  /** 網站的流水號；null 是不限。舊的檢視沒有這個欄位（undefined）。 */
  readonly site: number | null;
  /** 自訂欄位的條件：key 對到值，和網址的 `field.<key>` 同一種寫法。沒有條件時是 null。 */
  readonly fields: Readonly<Record<string, string>> | null;
  /**
   * 只有「我的工作」用：狀態類別的條件。null 是還沒結束的（預設）；`all` 是所有狀態；或一個類別。和 state 只能有一個。
   * 「我的工作」的 assignee 也不同：null 是「我」（預設），`all` 是所有人，另外是 `unassigned` 或人員編號。
   */
  readonly category: string | null;
  /** 只有「我的工作」用：只看這個專案（代號）。state 只有在有 project 時才有意義。 */
  readonly project: string | null;
  /**
   * 只有專案的表格檢視用：只看還沒結束的（`open=1`）。舊的檢視沒有這個欄位（undefined）；沒開時不送，所以是選填。
   * 後端的 SavedViewQuery 要有同名的欄位才存得住（2026-11-26 還沒有，見回報）。
   */
  readonly open?: boolean | null;
  /** 只有專案的表格檢視用：「14 天沒有更新」（`stale=1`）。存的是這個說法，不是日期；打開時才換成當下的時間。 */
  readonly stale?: boolean | null;
  /** 分組。專案的檢視是看板的：`assignee`、`field.<key>`，依狀態（預設）時是 null；「我的工作」是表格的：`project`，依急迫程度（預設）時是 null。 */
  readonly group: string | null;
}
