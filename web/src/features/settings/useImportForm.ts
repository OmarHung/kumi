import { t } from '@lingui/core/macro';
import { useState, type RefObject, type SubmitEvent } from 'react';
import { mapApiErrorToFields, type FieldMapping } from '../../lib/formErrors';
import { splitBlueprintIssues } from '../blueprint-file/blueprintIssues';
import { useBlueprintFile } from '../blueprint-file/useBlueprintFile';
import { useImportBlueprint } from './useImportBlueprint';

/** 摘要的問題在伺服器那邊的路徑是 /summary（不是藍圖檔裡的位置）。 */
const SUMMARY_FIELD = '/summary';
const SUMMARY_MAPPING: FieldMapping<typeof SUMMARY_FIELD> = { fields: [SUMMARY_FIELD] };

/** 匯入對話框的狀態：選的檔案、摘要、送出，以及失敗分成的三份（藍圖檔的問題、摘要欄位、表單上方）。 */
/** fileRef 是選檔按鈕：沒選檔就送出時把焦點放過去（ref 由對話框掛上，不放進回傳的物件：讀它的欄位會被 react-hooks/refs 擋）。 */
export function useImportForm(projectKey: string, fileRef: RefObject<HTMLButtonElement | null>, onImported: (changeSetNumber: number) => void) {
  const [summary, setSummary] = useState('');
  const [missingFile, setMissingFile] = useState(false);
  const mutation = useImportBlueprint(projectKey, onImported);
  const file = useBlueprintFile(() => {
    mutation.reset();
    setMissingFile(false);
  });
  const { issues, rest } = splitBlueprintIssues(mutation.error);
  const mapped = rest === null ? null : mapApiErrorToFields(rest, SUMMARY_MAPPING);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file.loaded === null) {
      setMissingFile(true);
      fileRef.current?.focus();
      return;
    }
    const trimmed = summary.trim();
    mutation.mutate({ blueprint: file.loaded.blueprint, ...(trimmed === '' ? {} : { summary: trimmed }) });
  }

  return {
    summary,
    setSummary,
    file,
    fileError: file.problem ?? (missingFile ? t`請選擇藍圖檔。` : undefined),
    issues,
    summaryError: mapped?.fieldErrors[SUMMARY_FIELD],
    formError: mapped?.formError ?? null,
    isPending: mutation.isPending,
    submit,
  };
}
