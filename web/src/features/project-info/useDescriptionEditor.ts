import { useState, type RefObject } from 'react';
import { isApiError } from '../../api/http';
import { submitDescription, useRefocusAfterClose, useServerBasedDraft } from '../item-page/descriptionDraft';
import { cellErrorMessage } from '../item-table/cells/EditableCell';

/**
 * 說明怎麼送出：專案說明與網站說明各自接上自己的端點，編輯的狀態（草稿、還原、焦點、衝突）共用同一套。
 * revision 是開始編輯時說明的版本（沒有版本的說明是 undefined）；onSaved 用伺服器回來的說明呼叫。
 */
export interface DescriptionSaver {
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  readonly reset: () => void;
  readonly save: (next: string | null, revision: string | undefined, onSaved: (saved: string | null) => void) => void;
}

/** 重新載入讀回來的最新說明；revision 對應 DescriptionSaver.save 的 revision。 */
export interface LatestDescription {
  readonly text: string | null;
  readonly revision: string;
}

export interface DescriptionEditorOptions {
  /** lib/draftStorage.ts 的 draftKey。 */
  readonly storageKey: string;
  /** 伺服器上現在的說明；沒有是 null。 */
  readonly current: string | null;
  /** 伺服器上現在的版本；沒有版本的說明不給。 */
  readonly revision?: string;
  readonly saver: DescriptionSaver;
  /** 422 的錯誤掛在哪些欄位（寫在編輯器下面）。 */
  readonly errorPaths: readonly string[];
  readonly entryRef: RefObject<HTMLButtonElement | null>;
  /** 有版本的說明才給：這個錯誤代碼是「別人先改了」，畫面留著使用者寫的字、提示並讓使用者選「看新的內容」或「用我的版本覆蓋」。 */
  readonly conflict?: {
    readonly code: string;
    readonly reload: () => Promise<LatestDescription>;
  };
}

/**
 * 衝突時的兩個選擇都要先讀最新的說明與版本：「看新的內容」換成它、「用我的版本覆蓋」拿最新的版本再送一次。
 * 讀不到就維持原狀：衝突的提示還在，使用者可以再按一次（寫的字在決定之前一直留著，來得及複製）。
 */
function useConflictResolution(conflict: DescriptionEditorOptions['conflict'], isSaving: boolean) {
  const [isResolving, setIsResolving] = useState(false);
  async function resolve(apply: (latest: LatestDescription) => void) {
    if (conflict === undefined || isResolving || isSaving) return;
    setIsResolving(true);
    try {
      apply(await conflict.reload());
    } catch {
      // 提示留著，不另外丟錯。
    } finally {
      setIsResolving(false);
    }
  }
  return { isResolving, resolve };
}

interface ConflictActionsContext {
  readonly draft: string | null;
  readonly setDraft: (draft: string | null) => void;
  readonly stored: ReturnType<typeof useServerBasedDraft>;
  readonly saver: DescriptionSaver;
  readonly close: (saved: string | null) => void;
  readonly resolution: ReturnType<typeof useConflictResolution>;
}

/** 衝突的兩個選擇：看新的內容（換成最新的、丟掉自己寫的）、用我的版本覆蓋（拿最新的版本號再送一次）。 */
function conflictActions({ draft, setDraft, stored, saver, close, resolution }: ConflictActionsContext) {
  return {
    reload: () =>
      resolution.resolve((latest) => {
        setDraft(latest.text ?? '');
        stored.rebase({ text: latest.text ?? '', revision: latest.revision });
        stored.clear();
        saver.reset();
      }),
    overwrite: () => {
      if (draft === null) return Promise.resolve();
      return resolution.resolve((latest) => {
        stored.rebase({ text: latest.text ?? '', revision: latest.revision });
        submitDescription(draft, latest.text, (next, done) => { saver.save(next, latest.revision, done); }, close);
      });
    },
  };
}

/**
 * 說明的編輯狀態（draft 是 null 就是沒有在編輯）：草稿存在這個分頁、回到這一頁時還原並進入編輯，
 * 儲存成功（回應已經寫進快取）、取消、沒改就儲存時清掉；結束編輯時焦點回到入口（「編輯」或「開始寫」）。
 * 衝突（409）時草稿一直留著，直到使用者選「看新的內容」（reload）或「用我的版本覆蓋」（overwrite，用最新的版本再送一次）。
 * start(initial) 的 initial 是目前的說明或開始寫時選的格式的內容；衝突的提示留著，直到做了選擇或取消（打字不算解決）；
 * discard 捨棄還原的草稿、回到伺服器上的內容並留在編輯中。
 * close(saved) 的 saved 是結束之後的說明，決定焦點回到「編輯」還是「開始寫」。草稿的規矩和項目的說明共用（item-page/descriptionDraft.ts）。
 */
export function useDescriptionEditor({ storageKey, current, revision, saver, errorPaths, entryRef, conflict }: DescriptionEditorOptions) {
  // 有版本的說明（有 conflict）把草稿依據的版本一起記下：還原的草稿送出自己依據的版本，別人改過就被擋成衝突。
  const stored = useServerBasedDraft(storageKey, current ?? '', revision, conflict !== undefined);
  const [draft, setDraft] = useState<string | null>(stored.restored);
  const resolution = useConflictResolution(conflict, saver.isPending);
  const requestRefocus = useRefocusAfterClose(draft, current !== null, entryRef);
  const isConflict = conflict !== undefined && saver.isError && isApiError(saver.error) && saver.error.code === conflict.code;

  function close(saved: string | null) {
    requestRefocus(saved !== null);
    setDraft(null);
    stored.clear();
    saver.reset();
  }

  function save() {
    if (draft === null || saver.isPending || resolution.isResolving) return;
    submitDescription(draft, current, (next, done) => { saver.save(next, stored.revision, done); }, close);
  }

  const { reload, overwrite } = conflictActions({ draft, setDraft, stored, saver, close, resolution });

  return {
    draft,
    isSaving: saver.isPending,
    isRestored: stored.isRestored,
    outdated: stored.outdated,
    isConflict,
    isResolving: resolution.isResolving,
    error: saver.isError && !isConflict ? cellErrorMessage(saver.error, errorPaths) : null,
    start: (initial: string) => {
      saver.reset();
      stored.rebase();
      setDraft(initial);
    },
    change: (next: string) => {
      setDraft(next);
      stored.save(next);
      if (saver.isError && !isConflict) saver.reset();
    },
    discard: () => {
      setDraft(current ?? '');
      stored.rebase();
      stored.clear();
    },
    save,
    reload,
    overwrite,
    cancel: () => { if (!saver.isPending && !resolution.isResolving) close(current); },
  };
}

export type DescriptionEditor = ReturnType<typeof useDescriptionEditor>;
