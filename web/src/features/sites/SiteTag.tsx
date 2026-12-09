import { useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import { sitePagePath } from '../../api/sites';
import type { SiteRef } from '../../api/siteTypes';
import { Badge } from '../../components/Badge/Badge';
import { IconButton } from '../../components/IconButton/IconButton';
import { UNLINK_ATTRIBUTE } from './useUnlinkFocus';
import styles from './SiteTag.module.css';

interface SiteTagProps {
  readonly site: SiteRef;
  /** 沒給就是唯讀：只有名稱連結。 */
  readonly onUnlink?: () => void;
  readonly isBusy?: boolean;
}

/**
 * 項目的欄位區用的網站小標籤：名稱連到網站頁，封存的標「已封存」，能改的人多一顆取消連結。
 * 取消連結是圖示按鈕，名稱寫明是哪一個網站（一列可能有好幾個標籤）。
 */
export function SiteTag({ site, onUnlink, isBusy = false }: SiteTagProps) {
  const { t } = useLingui();
  const siteName = site.name;
  return (
    <span className={styles.tag}>
      <Link to={sitePagePath(site.number)} className={styles.name}>
        {site.name}
      </Link>
      {site.archivedAt !== null && <Badge>{t`已封存`}</Badge>}
      {onUnlink !== undefined && (
        <IconButton icon="close" size="sm" label={t`取消連結 ${siteName}`} aria-disabled={isBusy || undefined} {...{ [UNLINK_ATTRIBUTE]: String(site.number) }} onClick={isBusy ? undefined : onUnlink} />
      )}
    </span>
  );
}
