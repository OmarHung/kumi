import { useLingui } from '@lingui/react/macro';
import { SelectField } from '../../components/Field/Field';
import type { SelectOption } from '../../components/Select/Select';
import { siteLabel } from '../../domain/siteFilter';
import { useSiteChoices } from './useSiteChoices';
import { toolbarFilterProps, type ToolbarFieldProps } from './toolbarField';

interface SiteFieldProps extends ToolbarFieldProps {
  /** 網站的流水號；null 是所有網站。 */
  readonly value: number | null;
  readonly onChange: (value: number | null) => void;
}

/**
 * 組織有沒有網站可選：沒有網站、也沒有條件指著網站時不畫（欄位不佔位子）；網址指著它時照畫，才拿得掉。
 * 訪客與清單讀不到時（null）沒有網站可選，網址沒指著它就不畫。
 */
export function useSiteFilterVisible(value: number | null, isEnabled: boolean): boolean {
  const { sites } = useSiteChoices(isEnabled);
  return isEnabled && ((sites?.length ?? 0) > 0 || value !== null);
}

/** 網站：所有網站，再來是每一個（沒封存的在前，封存的標「已封存」）。選了就換。 */
export function SiteField({ value, onChange, isToolbar }: SiteFieldProps) {
  const { t } = useLingui();
  const { sites } = useSiteChoices();
  const known: readonly SelectOption[] = (sites ?? []).map((site) => ({ value: String(site.number), label: siteLabel(site.number, sites) }));
  // 網址或存的檢視指到清單裡沒有的（還在載入、讀不到）：選單上要看得到，也選得回「所有網站」。
  const options: readonly SelectOption[] = [
    { value: '', label: t`所有網站` },
    ...known,
    ...(value !== null && !known.some((option) => option.value === String(value)) ? [{ value: String(value), label: siteLabel(value, sites) }] : []),
  ];
  return (
    <SelectField
      {...toolbarFilterProps(isToolbar)}
      label={t`網站`}
      value={value === null ? '' : String(value)}
      options={options}
      onChange={(next) => {
        onChange(next === '' ? null : Number(next));
      }}
    />
  );
}
