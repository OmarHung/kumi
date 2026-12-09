import { msg } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { formatDocumentTitle } from '../../components/DocumentTitle';
import { badgedFaviconUrl, badgeFill, TAB_BADGE_COLORS, type TabBadge, type TabBadgePosition, type TabBadgeSize } from '../inbox/faviconBadge';
import { lazyLabels } from '../../i18n/lazyLabels';
import styles from './TabBadgePreview.module.css';

const UNREAD_SAMPLE = 3;
const CORNERS = lazyLabels<TabBadgePosition>({
  'top-right': msg`右上角`,
  'bottom-right': msg`右下角`,
  'top-left': msg`左上角`,
  'bottom-left': msg`左下角`,
});

const SIZE_LABELS = lazyLabels<TabBadgeSize>({
  small: msg({ message: '小', context: '分頁圓點的大小' }),
  medium: msg({ message: '中', context: '分頁圓點的大小' }),
  large: msg({ message: '大', context: '分頁圓點的大小' }),
});

/**
 * 「分頁的未讀提示」的示意圖：左邊是放大的圖示（分頁上只有 16px，看不清楚位置與大小），右邊是一個分頁的樣子
 * （實際大小的圖示加上帶未讀數的標題）。兩個圖示和真的分頁用同一個產生的圖，不會和實際的不一樣。高度固定，換選項時版面不跳。
 */
export function TabBadgePreview({ badge }: { readonly badge: TabBadge }) {
  const { t } = useLingui();
  const url = badgedFaviconUrl(badge);
  const sampleTitle = formatDocumentTitle(t`我的工作`, UNREAD_SAMPLE);
  const corner = CORNERS[badge.position];
  const size = SIZE_LABELS[badge.size];
  const customColor = badgeFill(badge);
  const color = badge.color === 'custom' ? t`自訂顏色（${customColor}）` : TAB_BADGE_COLORS[badge.color].label;
  // 整張圖是一張圖片（role="img"）：報讀軟體唸這一句，說出圓點現在的樣子。
  const description = t`示意圖：分頁的圖示${corner}有一個${color}的圓點（${size}），標題前面是未讀數：「${sampleTitle}」。`;
  return (
    <div role="img" aria-label={description} className={styles.preview}>
      <img src={url} alt="" className={styles.large} />
      <span className={styles.tab}>
        <img src={url} alt="" className={styles.tabIcon} />
        <span className={styles.tabTitle}>{sampleTitle}</span>
      </span>
    </div>
  );
}
