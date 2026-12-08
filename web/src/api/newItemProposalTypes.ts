/** AI 助理的新增項目建議的型別（從 aiTypes.ts 分出來，那裡照舊匯出）。 */

/**
 * AI 助理提出的新增項目建議（internal/HANDOFF-ai-new-items.md）：按「全部建立」才以自己的身分依序建立。
 * status 是 applying 時正在建立（另一個分頁按的）；建立的過程中斷了會讀成 applied 加 error。
 */
export interface NewItemProposal {
  readonly id: string;
  readonly projectKey: string;
  readonly items: readonly NewItemDraft[];
  /** 和 items 一一對應：已經建立的項目編號，沒建立是 null。 */
  readonly createdKeys: readonly (string | null)[];
  readonly status: 'pending' | 'applying' | 'applied' | 'dismissed';
  readonly createdAt: string;
  readonly decidedAt: string | null;
  /** 有項目沒建立成功、或建立的過程中斷：哪些沒建立。 */
  readonly error: string | null;
  /** 建立項目之前先加進專案的人（負責人還不是成員時）；套用時先加人、再建項目。 */
  readonly addMembers: readonly MemberAddition[];
}

/** 新增項目的建議裡，建立項目之前要先加進專案的一個人。名稱是建立建議時的。 */
export interface MemberAddition {
  readonly personId: string;
  readonly role: string;
  readonly displayName: string | null;
  readonly roleName: string | null;
}

/** 建議新增的一個項目；狀態一律從流程的第一個狀態開始。 */
export interface NewItemDraft {
  /** 項目類型的 key。 */
  readonly type: string;
  readonly title: string;
  /** 同一份建議裡的代稱，讓後面的項目掛在它底下。 */
  readonly ref: string | null;
  /** Markdown。 */
  readonly description: string | null;
  /** 人員編號。 */
  readonly assigneeId: string | null;
  readonly priority: 'none' | 'low' | 'medium' | 'high' | 'urgent' | null;
  /** yyyy-MM-dd。 */
  readonly startDate: string | null;
  readonly dueDate: string | null;
  readonly estimate: number | null;
  /** 掛在既有的項目底下（編號）。 */
  readonly parentKey: string | null;
  /** 掛在同一份建議裡前面的項目底下（它的 ref）。 */
  readonly parentRef: string | null;
  /** 排進的週期（編號）。 */
  readonly cycleId: string | null;
  /** 歸屬的里程碑（編號）。 */
  readonly milestoneId: string | null;
  /** 自訂欄位 {key: 值}。 */
  readonly fields: Readonly<Record<string, unknown>>;
  /** 建好這個項目後附上的檔案：這則對話裡使用者上傳的。 */
  readonly attachments: readonly NewItemAttachment[];
}

/** 新增項目建議裡要附上的一個檔案；名稱與大小是建立建議時的。 */
export interface NewItemAttachment {
  readonly attachmentId: string | null;
  readonly fileName: string | null;
  readonly sizeBytes: number | null;
}
