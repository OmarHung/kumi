import { t } from '@lingui/core/macro';
import { Fragment } from 'react';
import { Link } from 'react-router';
import { sitePagePath, useProjectItemSites } from '../../../api/sites';
import type { Item } from '../../../api/types';
import { archivedSiteSuffix } from '../../../domain/siteFilter';
import { EmptyValue } from '../../work-items/ItemCells';
import styles from './Cells.module.css';
import { listSeparator } from '../../../domain/listText';

/**
 * 「網站」欄：這個項目連到的網站，名稱連到網站頁，好幾個用頓號接起來，封存的標「已封存」。唯讀（連結在項目頁改）。
 * 這個專案的連結一次讀一份（表格每一格共用同一份查詢）；沒有連網站、還在讀、讀不到都是空的，不擋表格。
 * 還在讀、讀不到時連報讀的「沒有網站」也不說：那不是事實。
 * 欄寬放不下時後面的網站整個被省略號吃掉（連結點不到），所以完整的一串放在 `title`（docs/DESIGN.md 第 3 節的截斷）。
 */
export function SiteCell({ item }: { readonly item: Item }) {
  const links = useProjectItemSites(item.projectKey);
  if (links.data === undefined) return <span className={styles.static} />;
  const sites = links.data.find((entry) => entry.itemKey === item.key)?.sites ?? [];
  const separator = listSeparator();
  const fullText = sites
    .map((site) => (site.archivedAt === null ? site.name : `${site.name}${archivedSiteSuffix()}`))
    .join(separator);
  return (
    <span className={styles.static}>
      {sites.length === 0 ? (
        <EmptyValue label={t`沒有網站`} />
      ) : (
        <span title={fullText}>
          {sites.map((site, index) => (
            <Fragment key={site.number}>
              {index > 0 && separator}
              <Link to={sitePagePath(site.number)} className={styles.siteLink}>
                {site.name}
              </Link>
              {site.archivedAt !== null && archivedSiteSuffix()}
            </Fragment>
          ))}
        </span>
      )}
    </span>
  );
}
