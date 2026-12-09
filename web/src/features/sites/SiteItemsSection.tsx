import { useId, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import { errorMessage } from '../../api/http';
import { unlinkSiteItem, useSiteWrite } from '../../api/sites';
import type { Site, SiteItemLink } from '../../api/siteTypes';
import { Avatar } from '../../components/Avatar/Avatar';
import { IconButton } from '../../components/IconButton/IconButton';
import { List, ListRow, type ListMeta } from '../../components/List/List';
import { Notice } from '../../components/Notice/Notice';
import { formatInstant, formatRelativeTime } from '../../domain/time';
import { StateBadge } from '../work-items/ItemCells';
import { itemPagePath } from '../work-items/itemLinks';
import { UNLINK_ATTRIBUTE, useUnlinkFocus } from './useUnlinkFocus';
import styles from './Sites.module.css';

/** 伺服器列出的上限（最近更新的 50 個）；超過時才說「共 N 個」。 */
const LISTED_ITEMS = 50;

function metaOf(item: SiteItemLink, now: number): readonly ListMeta[] {
  const assignee =
    item.assignee === null
      ? { key: 'assignee', content: t`沒有負責人`, isVisuallyHidden: true }
      : {
          key: 'assignee',
          label: t`負責人`,
          content: (
            <>
              <Avatar name={item.assignee.displayName} size="sm" decorative />
              {item.assignee.displayName}
            </>
          ),
        };
  return [
    { key: 'state', label: t({ message: '狀態', context: '項目的狀態欄' }), content: <StateBadge label={item.stateName} category={item.stateCategory} /> },
    assignee,
    { key: 'updated', label: t`最後更新`, content: <span title={formatInstant(item.updatedAt)}>{formatRelativeTime(item.updatedAt, now)}</span> },
  ];
}

interface RowProps {
  readonly item: SiteItemLink;
  readonly now: number;
  readonly isBusy: boolean;
  readonly onUnlink: () => void;
}

function ItemRow({ item, now, isBusy, onUnlink }: RowProps) {
  const { t } = useLingui();
  const itemKey = item.key;
  return (
    <ListRow
      title={
        <Link to={itemPagePath(item.projectKey, item.key)} className={styles.siteLink}>
          <span className={styles.code}>{item.key}</span> {item.title}
        </Link>
      }
      titleText={`${item.key} ${item.title}`}
      meta={metaOf(item, now)}
      trailing={
        item.canUnlink ? (
          <IconButton
            icon="close"
            size="sm"
            label={t`取消連結項目 ${itemKey}`}
            aria-disabled={isBusy || undefined}
            {...{ [UNLINK_ATTRIBUTE]: item.key }}
            onClick={() => {
              if (!isBusy) onUnlink();
            }}
          />
        ) : undefined
      }
    />
  );
}

/** 網站頁的「項目」區：連結的項目（最近更新的 50 個）。連結從項目那邊做，這裡只能取消。 */
export function SiteItemsSection({ site }: { readonly site: Site }) {
  const { t } = useLingui();
  const itemCount = site.itemCount;
  const listedItems = LISTED_ITEMS;
  const headingId = useId();
  const [now] = useState(() => Date.now());
  const unlink = useSiteWrite((itemKey: string) => unlinkSiteItem(site.number, itemKey));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const containerRef = useRef<HTMLElement>(null);
  const focus = useUnlinkFocus(containerRef, site.items.map((item) => item.key));
  return (
    <section ref={containerRef} className={styles.section} aria-labelledby={headingId}>
      <div className={styles.sectionHeader}>
        <h2 ref={headingRef} id={headingId} className={styles.sectionHeading} tabIndex={-1}>
          {t`項目`}
        </h2>
      </div>
      {unlink.isError && (
        <Notice tone="danger" onDismiss={unlink.reset}>
          {errorMessage(unlink.error)}
        </Notice>
      )}
      {site.items.length === 0 ? (
        <p className={styles.muted}>{t`還沒有連結的項目。可以在項目的「網站」欄連過來。`}</p>
      ) : (
        <>
          <List label={t`連結的項目`}>
            {site.items.map((item) => (
              <ItemRow
                key={item.key}
                item={item}
                now={now}
                isBusy={unlink.isPending}
                onUnlink={() => {
                  focus.begin(item.key, [headingRef]);
                  unlink.mutate(item.key, { onSuccess: focus.onSuccess });
                }}
              />
            ))}
          </List>
          {site.itemCount > site.items.length && (
            <p className={styles.muted}>{t`共 ${itemCount} 個，列出最近更新的 ${listedItems} 個。`}</p>
          )}
        </>
      )}
    </section>
  );
}
