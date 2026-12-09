import { useLingui } from '@lingui/react/macro';
import type { Ref, RefObject } from 'react';
import type { SiteRef } from '../../api/siteTypes';
import { Icon } from '../../components/Icon/Icon';
import { Select } from '../../components/Select/Select';
import styles from './SiteLinkPicker.module.css';

interface SiteLinkPickerProps {
  /** 可以選的網站：呼叫端已經拿掉連過的與封存的。 */
  readonly candidates: readonly SiteRef[];
  readonly onPick: (site: SiteRef) => void;
  /**
   * 送出中：用 aria-disabled 而不是 disabled（停用的按鈕會讓焦點掉到頁面本體），按了不開；
   * 呼叫端的處理函式也要擋重複送出。
   */
  readonly isBusy?: boolean;
  readonly ref?: Ref<HTMLButtonElement>;
  /** 選了最後一個候選之後這個控制項會消失：選之前先把焦點放到這裡（區塊標題），不讓焦點落空。 */
  readonly emptiedFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * 「連結網站」：按鈕長得像一般的次要按鈕，打開是有篩選框的下拉清單（網站可能有幾百個）。
 * 選了馬上連結，不另外留「確定」：值永遠是空的，選過的網站會從候選裡消失。
 * 沒有可選的就不畫，免得開出一個空清單。
 */
export function SiteLinkPicker({ candidates, onPick, isBusy = false, ref, emptiedFocusRef }: SiteLinkPickerProps) {
  const { t } = useLingui();
  if (candidates.length === 0) return null;
  const label = t`連結網站`;
  return (
    <Select
      aria-label={label}
      className={styles.picker}
      size="sm"
      width="content"
      value=""
      ref={ref}
      aria-disabled={isBusy || undefined}
      aria-busy={isBusy || undefined}
      options={candidates.map((site) => ({ value: String(site.number), label: site.name, keywords: site.url === null ? [] : [site.url] }))}
      display={
        <span className={styles.display}>
          <Icon name="add" />
          {label}
        </span>
      }
      showChevron
      onChange={(value) => {
        const picked = candidates.find((site) => String(site.number) === value);
        if (picked === undefined || isBusy) return;
        if (candidates.length === 1) emptiedFocusRef?.current?.focus();
        onPick(picked);
      }}
    />
  );
}
