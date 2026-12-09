import { useLingui } from '@lingui/react/macro';
import type { Ref } from 'react';
import { SITE_URL_MAX } from '../../api/sites';
import { TextField } from '../../components/Field/Field';

interface SiteUrlFieldProps {
  readonly value: string;
  readonly error: string | undefined;
  readonly onChange: (value: string) => void;
  readonly ref?: Ref<HTMLInputElement>;
  readonly disabled?: boolean;
}

/** 網站的網址欄（可以不填）：新增、改名稱與網址、從專案資訊頁建立三處共用，欄位與錯誤對應（SITE_ERROR_MAPPING）只有一份。 */
export function SiteUrlField({ value, error, onChange, ref, disabled = false }: SiteUrlFieldProps) {
  const { t } = useLingui();
  return (
    <TextField
      ref={ref}
      label={t`網址`}
      type="url"
      value={value}
      maxLength={SITE_URL_MAX}
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      hint={t`可以不填；要以 http:// 或 https:// 開頭。`}
      error={error}
      onChange={(event) => { onChange(event.target.value); }}
    />
  );
}
