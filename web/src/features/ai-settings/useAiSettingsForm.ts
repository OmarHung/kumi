import { t } from '@lingui/core/macro';
import { useState } from 'react';
import { useSaveAiSettings } from '../../api/aiSettings';
import type { AiEffort, AiSelection, AiSettings, AiSettingsInput } from '../../api/aiTypes';
import { isApiError } from '../../api/http';
import { hasErrors, mapApiErrorToFields, stripPathPrefix, type FieldErrors } from '../../lib/formErrors';
import { useUnsavedChangesGuard } from '../../lib/useUnsavedChangesGuard';
import { draftFromLimits, LIMIT_FIELDS, limitsFromDraft, sameLimits, validateLimits, type LimitField, type LimitsDraft } from './usageLimits';
import { effectiveSelection, findChoice, modelChoices, sameSelection, selectionFor, type ModelChoice } from './aiSelection';

const HTTP_TOO_MANY_REQUESTS = 429;

export interface AiSettingsFormState {
  readonly enabled: boolean;
  readonly allowPersonal: boolean;
  /** 畫面上有效的預設：選的連線或模型已經被刪掉、關掉時是 null。 */
  readonly selection: AiSelection | null;
  readonly choices: readonly ModelChoice[];
  readonly choice: ModelChoice | undefined;
  /** 用量上限三個欄位（照輸入的字，空字串是不限）與各自的錯誤。 */
  readonly limits: LimitsDraft;
  readonly limitErrors: FieldErrors<LimitField>;
  /** 每次送出後有欄位出錯就加一：畫面照它把焦點移到第一個有問題的欄位。 */
  readonly focusCount: number;
  readonly formError: string | null;
  readonly message: string | null;
  readonly isSaving: boolean;
  /** 兩塊之中有一塊正在存：兩顆儲存鈕都先擋著（整份取代，同時送會互相蓋掉）。 */
  readonly isAnySaving: boolean;
  readonly hasChanges: boolean;
  readonly guardDialog: ReturnType<typeof useUnsavedChangesGuard>['dialog'];
  readonly setEnabled: (enabled: boolean) => void;
  readonly setAllowPersonal: (allowed: boolean) => void;
  readonly chooseModel: (value: string) => void;
  readonly chooseEffort: (effort: AiEffort | null) => void;
  readonly setLimit: (field: LimitField, value: string) => void;
  readonly save: () => void;
  /** 「成員自己的 AI」一塊：自己的儲存鈕與結果，只送這一個勾選，其他照存著的設定。 */
  readonly policyMessage: string | null;
  readonly policyFormError: string | null;
  readonly isPolicySaving: boolean;
  readonly savePolicy: () => void;
}

/** 用量上限欄位的錯誤，以及每次出錯後加一的計數（畫面照它把焦點移到第一個有問題的欄位）。 */
function useLimitFeedback() {
  const [errors, setErrors] = useState<FieldErrors<LimitField>>({});
  const [focusCount, setFocusCount] = useState(0);
  return {
    errors,
    focusCount,
    clear: (field: LimitField) => {
      setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)));
    },
    reset: () => {
      setErrors({});
    },
    show: (next: FieldErrors<LimitField>) => {
      setErrors(next);
      if (hasErrors(next)) setFocusCount((count) => count + 1);
    },
  };
}

/** 儲存與它的結果說明（「已儲存。」或失敗的原因）；改了任何東西就清掉上一次的結果。 */
function useSettingsSave() {
  const [formError, setFormError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const limitFeedback = useLimitFeedback();
  const mutation = useSaveAiSettings();
  return {
    formError,
    message,
    limitErrors: limitFeedback.errors,
    focusCount: limitFeedback.focusCount,
    clearLimitError: limitFeedback.clear,
    isSaving: mutation.isPending,
    touch: () => {
      setMessage(null);
      setFormError(null);
    },
    run: (input: AiSettingsInput, limits: LimitsDraft, limitsChanged: boolean, onSaved: () => void) => {
      if (mutation.isPending) return;
      setMessage(null);
      setFormError(null);
      limitFeedback.reset();
      // 上限沒改就不帶：伺服器沿用存的，兩位管理員同時開著頁面時不會把別人改的上限蓋回去。
      const found = limitsChanged ? validateLimits(limits) : {};
      if (hasErrors(found)) {
        limitFeedback.show(found);
        return;
      }
      mutation.mutate(limitsChanged ? { ...input, limits: limitsFromDraft(limits) } : input, {
        onSuccess: () => {
          onSaved();
          setMessage(t`已儲存。`);
        },
        onError: (error) => {
          const isRateLimited = isApiError(error) && error.status === HTTP_TOO_MANY_REQUESTS;
          const mapped = mapApiErrorToFields(stripPathPrefix(error, 'limits.'), { fields: LIMIT_FIELDS });
          limitFeedback.show(mapped.fieldErrors);
          setFormError(isRateLimited ? t`請求太頻繁，請稍後再試。` : mapped.formError);
        },
      });
    },
  };
}

function hasUnsavedChanges(
  settings: AiSettings,
  choices: readonly ModelChoice[],
  draft: { readonly enabled: boolean; readonly allowPersonal: boolean; readonly selection: AiSelection | null; readonly limits: LimitsDraft },
): boolean {
  return (
    !sameLimits(draft.limits, draftFromLimits(settings.limits)) ||
    draft.enabled !== settings.enabled ||
    draft.allowPersonal !== settings.allowPersonalConnections ||
    !sameSelection(draft.selection, effectiveSelection(choices, settings.default))
  );
}

/** 用量上限的草稿：沒改的欄位照存著的設定。 */
function useLimitsDraft(settings: AiSettings, save: Pick<ReturnType<typeof useSettingsSave>, 'touch' | 'clearLimitError'>) {
  const [draft, setDraft] = useState<Partial<LimitsDraft>>({});
  const limits: LimitsDraft = { ...draftFromLimits(settings.limits), ...draft };
  return {
    limits,
    setLimit: (field: LimitField, value: string) => {
      save.touch();
      save.clearLimitError(field);
      setDraft((current) => ({ ...current, [field]: value }));
    },
    reset: () => {
      setDraft({});
    },
  };
}

/** 兩個勾選的草稿：沒動過的照存著的設定。兩個勾選在不同的區塊、各自儲存，改了只清自己那一塊的結果。 */
function useFlagDrafts(settings: AiSettings, touchAssistant: () => void, touchPolicy: () => void) {
  const [draft, setDraft] = useState<{ readonly enabled?: boolean; readonly allowPersonal?: boolean }>({});
  return {
    enabled: draft.enabled ?? settings.enabled,
    allowPersonal: draft.allowPersonal ?? settings.allowPersonalConnections,
    setEnabled: (next: boolean) => {
      touchAssistant();
      setDraft((current) => ({ ...current, enabled: next }));
    },
    setAllowPersonal: (next: boolean) => {
      touchPolicy();
      setDraft((current) => ({ ...current, allowPersonal: next }));
    },
    resetEnabled: () => {
      setDraft(({ allowPersonal }) => (allowPersonal === undefined ? {} : { allowPersonal }));
    },
    resetAllowPersonal: () => {
      setDraft(({ enabled }) => (enabled === undefined ? {} : { enabled }));
    },
  };
}

type SaveStatus = Pick<AiSettingsFormState, 'limitErrors' | 'focusCount' | 'formError' | 'message' | 'isSaving'>;

/** 「開放給成員」那一塊的儲存結果與上限欄位的錯誤。 */
function assistantSaveStatus(save: ReturnType<typeof useSettingsSave>): SaveStatus {
  return { limitErrors: save.limitErrors, focusCount: save.focusCount, formError: save.formError, message: save.message, isSaving: save.isSaving };
}

type PolicyActions = Pick<AiSettingsFormState, 'policyMessage' | 'policyFormError' | 'isPolicySaving' | 'savePolicy'>;

/** 「成員自己的 AI」那一塊的儲存：開放、預設照存著的送，上限不帶（伺服器沿用），不會把另一塊沒存的修改一起存掉。 */
function policyActions(
  settings: AiSettings,
  policySave: ReturnType<typeof useSettingsSave>,
  draft: { readonly allowPersonal: boolean; readonly limits: LimitsDraft; readonly isOtherSaving: boolean; readonly onSaved: () => void },
): PolicyActions {
  return {
    policyMessage: policySave.message,
    policyFormError: policySave.formError,
    isPolicySaving: policySave.isSaving,
    savePolicy: () => {
      if (draft.isOtherSaving) return;
      const saved = { enabled: settings.enabled, allowPersonalConnections: draft.allowPersonal, default: effectiveSelection(modelChoices(settings.connections), settings.default) };
      policySave.run(saved, draft.limits, false, draft.onSaved);
    },
  };
}

/**
 * 「啟用」、「允許個人」與「預設」的草稿。連線的增減不經過這裡（對話框自己存），所以起點永遠是快取裡存著的設定；
 * 草稿選的模型在清單上已經不存在時，當作沒選（存的時候送 null）。
 */
export function useAiSettingsForm(settings: AiSettings): AiSettingsFormState {
  const [draftSelection, setDraftSelection] = useState<{ readonly value: AiSelection | null } | null>(null);
  const save = useSettingsSave();
  const policySave = useSettingsSave();
  const limitsState = useLimitsDraft(settings, save);
  const flags = useFlagDrafts(settings, save.touch, policySave.touch);

  const choices = modelChoices(settings.connections);
  const { enabled, allowPersonal } = flags;
  const selection = effectiveSelection(choices, draftSelection === null ? settings.default : draftSelection.value);
  const { limits } = limitsState;
  const hasChanges = hasUnsavedChanges(settings, choices, { enabled, allowPersonal, selection, limits });
  const guard = useUnsavedChangesGuard(hasChanges, t`離開這一頁的話，AI 設定的修改會不見。`);

  return {
    enabled,
    allowPersonal,
    selection,
    choices,
    choice: findChoice(choices, selection),
    limits,
    ...assistantSaveStatus(save),
    hasChanges,
    guardDialog: guard.dialog,
    setEnabled: flags.setEnabled,
    setAllowPersonal: flags.setAllowPersonal,
    chooseModel: (value) => {
      const next = choices.find((candidate) => candidate.value === value);
      if (next === undefined) return;
      save.touch();
      setDraftSelection({ value: selectionFor(next, selection?.effort ?? null) });
    },
    chooseEffort: (effort) => {
      if (selection === null) return;
      save.touch();
      setDraftSelection({ value: { ...selection, effort } });
    },
    setLimit: limitsState.setLimit,
    // 只送這一塊的修改：另一塊（成員自己的 AI）改了沒存的勾選照存著的值送，不會被這顆鈕一起存掉。
    save: () => {
      // 另一塊正在存時不送：兩個請求都是整份取代，後到的會把先到的改回去。
      if (policySave.isSaving) return;
      const limitsChanged = !sameLimits(limits, draftFromLimits(settings.limits));
      save.run({ enabled, allowPersonalConnections: settings.allowPersonalConnections, default: selection }, limits, limitsChanged, () => {
        flags.resetEnabled();
        setDraftSelection(null);
        limitsState.reset();
      });
    },
    isAnySaving: save.isSaving || policySave.isSaving,
    ...policyActions(settings, policySave, { allowPersonal, limits, isOtherSaving: save.isSaving, onSaved: flags.resetAllowPersonal }),
  };
}
