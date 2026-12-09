import { useLingui } from '@lingui/react/macro';
import { useState, type Ref } from 'react';
import { useDescriptionTemplates } from '../../api/projectDescription';
import { SelectField } from '../../components/Field/Field';

const NO_FORMAT = '__none__';

/**
 * 「專案說明」下拉的狀態：預先選「不套用」（使用者 2026-11-30 要的：大多數專案開的時候還沒有網址、主機這些資料，
 * 先填一份空的架構只是要回頭刪）；選了格式就送那一份的內容，選「不套用」或讀不到時 description 是 undefined（不送）。
 * 組織的「預設」格式照舊是專案資訊頁「開始寫」用的那一份，在這裡只是排在格式的最前面。
 */
export function useDescriptionFormat() {
  const templates = useDescriptionTemplates();
  const [choice, setChoice] = useState<string | null>(null);
  const list = templates.data ?? [];
  const value = choice ?? NO_FORMAT;
  const body = list.find((template) => template.id === value)?.body;
  return { templates, value, setChoice, description: body === undefined || body.trim() === '' ? undefined : body };
}

export type DescriptionFormat = ReturnType<typeof useDescriptionFormat>;

interface DescriptionFormatFieldProps {
  readonly ref: Ref<HTMLButtonElement>;
  readonly format: DescriptionFormat;
  readonly error: string | undefined;
  /** 選了別的格式之後（例如清掉上一次送出的錯誤）。 */
  readonly onChosen: () => void;
}

/**
 * 開新專案時預先填進「專案說明」的格式。讀不到時只剩「不套用」並寫一行說明，不擋開專案；載入中先停用（還沒有格式可選）。
 */
export function DescriptionFormatField({ ref, format, error, onChosen }: DescriptionFormatFieldProps) {
  const { t } = useLingui();
  const { templates, value } = format;
  const list = templates.data ?? [];
  const none = { value: NO_FORMAT, label: t`不套用` };
  // 預先選的「不套用」排第一個，格式接在分隔線後面。
  const formats = list.map((template, index) => ({ value: template.id, label: template.name, startsGroup: index === 0 }));
  return (
    <SelectField
      ref={ref}
      label={t`專案說明`}
      value={templates.isPending ? '' : value}
      placeholder={templates.isPending ? t`載入中…` : undefined}
      options={templates.isPending ? [] : [none, ...formats]}
      disabled={templates.isPending}
      hint={templates.isError ? t`說明格式讀不到` : t`建立時把這個格式的內容寫進專案說明，之後可以在專案的「資訊」改。`}
      error={error}
      onChange={(next) => {
        format.setChoice(next);
        onChosen();
      }}
    />
  );
}
