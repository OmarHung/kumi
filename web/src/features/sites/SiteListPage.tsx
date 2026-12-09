import { useState } from 'react';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import { SITE_SEARCH_MAX, sitePagePath, useSites } from '../../api/sites';
import type { SiteListEntry } from '../../api/siteTypes';
import { useCurrentUser } from '../../auth/CurrentUser';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { CheckboxField } from '../../components/CheckboxField/CheckboxField';
import { TextField } from '../../components/Field/Field';
import { List, ListRow, type ListMeta } from '../../components/List/List';
import { PageBar } from '../../components/PageBar/PageBar';
import { PageLayout } from '../../components/PageLayout/PageLayout';
import { Skeleton } from '../../components/Skeleton/Skeleton';
import { EmptyState, ErrorState, RefetchErrorNotice } from '../../components/StatusViews/StatusViews';
import { Toolbar } from '../../components/Toolbar/Toolbar';
import { formatInstant, formatRelativeTime } from '../../domain/time';
import { useSettledText } from '../jump/useSettledText';
import { SiteFormDialog } from './SiteFormDialog';
import { SiteUrl } from './SiteUrl';
import styles from './Sites.module.css';
import { listSeparator } from '../../domain/listText';

const SKELETON_ROWS = 4;

function metaOf(site: SiteListEntry, now: number): readonly ListMeta[] {
  const updatedByName = site.updatedBy.displayName;
  const updatedWhen = formatRelativeTime(site.updatedAt, now);
  return [
    ...(site.archivedAt === null ? [] : [{ key: 'archived', content: <Badge>{t`已封存`}</Badge> }]),
    // 只有搜尋比對到說明、名稱與網址都沒比對到時才有：讓人看得出這一列為什麼出現。
    ...(site.snippet === null ? [] : [{ key: 'snippet', label: t`說明裡的`, content: site.snippet }]),
    ...(site.url === null ? [] : [{ key: 'url', label: t`網址`, content: <SiteUrl url={site.url} /> }]),
    ...(site.projects.length === 0
      ? []
      : [{ key: 'projects', label: t`專案`, content: site.projects.map((project) => project.key).join(listSeparator()) }]),
    {
      key: 'updated',
      label: t`最後更新`,
      content: (
        <span title={formatInstant(site.updatedAt)}>
          {t`${updatedByName}・${updatedWhen}`}
        </span>
      ),
    },
  ];
}

function SiteList({ sites }: { readonly sites: readonly SiteListEntry[] }) {
  const { t } = useLingui();
  // 同一份清單用同一個「現在」。
  const [now] = useState(() => Date.now());
  return (
    <List label={t`網站`}>
      {sites.map((site, index) => (
        <ListRow
          key={site.number}
          title={<Link to={sitePagePath(site.number)} className={styles.siteLink}>{site.name}</Link>}
          titleText={site.name}
          meta={metaOf(site, now)}
          isContentStart={index === 0}
        />
      ))}
    </List>
  );
}

interface ContentProps {
  readonly text: string;
  readonly includesArchived: boolean;
  readonly canCreate: boolean;
  readonly onCreate: () => void;
}

function SitesContent({ text, includesArchived, canCreate, onCreate }: ContentProps) {
  const { t } = useLingui();
  const sites = useSites({ q: text, archived: includesArchived }, { keepsPreviousData: true });
  if (sites.isPending) return <Skeleton label={t`正在載入網站…`} rows={SKELETON_ROWS} />;
  // 只有第一次就讀不到才換成錯誤；已經有清單時重抓失敗，留著清單、多一行提示。
  if (sites.isLoadingError) {
    return (
      <ErrorState
        error={sites.error}
        onRetry={() => {
          void sites.refetch();
        }}
      />
    );
  }
  const notice = <RefetchErrorNotice query={sites} message={t`無法更新網站清單，畫面上可能是舊的。`} />;
  if (sites.data.length === 0 && text !== '') {
    return (
      <>
        {notice}
        <EmptyState title={t`沒有符合的網站`}>{t`換個關鍵字試試；名稱、網址與說明都會比對。`}</EmptyState>
      </>
    );
  }
  if (sites.data.length === 0) {
    const action = canCreate ? <Button variant="primary" onClick={onCreate}>{t`新增網站`}</Button> : undefined;
    return (
      <>
        {notice}
        <EmptyState title={t`還沒有網站`} action={action}>
          {t`每個網站一頁，寫網址、主機、部署方式；案子與維運的項目都能連到這裡。`}
          {canCreate ? '' : t`請組織的成員開一個，開好之後會出現在這裡。`}
        </EmptyState>
      </>
    );
  }
  return (
    <>
      {notice}
      <SiteList sites={sites.data} />
    </>
  );
}

interface SiteToolbarProps {
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly includesArchived: boolean;
  readonly onIncludesArchived: (value: boolean) => void;
}

function SiteToolbar({ text, onText, includesArchived, onIncludesArchived }: SiteToolbarProps) {
  const { t } = useLingui();
  return (
    <Toolbar>
      <TextField
        size="sm"
        isLabelHidden
        leadingIcon="search"
        label={t`搜尋網站`}
        type="search"
        value={text}
        maxLength={SITE_SEARCH_MAX}
        placeholder={t`名稱、網址或說明`}
        onChange={(event) => {
          onText(event.target.value);
        }}
      />
      <CheckboxField
        label={t`顯示已封存`}
        checked={includesArchived}
        onChange={(event) => {
          onIncludesArchived(event.target.checked);
        }}
      />
    </Toolbar>
  );
}

/**
 * 網站清單（/sites）：看得到的網站，沒封存的在前；勾「顯示已封存」才列封存的。
 * 搜尋打字停下來才查（名稱、網址、說明）。訪客看不到網站，也沒有「新增網站」。
 */
export function SiteListPage() {
  const { t } = useLingui();
  const user = useCurrentUser();
  const canCreate = user.role !== 'guest';
  const [text, setText] = useState('');
  const settled = useSettledText(text).trim();
  const [includesArchived, setIncludesArchived] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const openCreate = () => {
    setIsCreating(true);
  };
  const createButton = canCreate ? (
    <Button variant="primary" onClick={openCreate}>
      {t`新增網站`}
    </Button>
  ) : undefined;
  const toolbar = <SiteToolbar text={text} onText={setText} includesArchived={includesArchived} onIncludesArchived={setIncludesArchived} />;
  return (
    <PageLayout variant="list" bar={<PageBar title={t`網站`} actions={createButton} />} toolbar={toolbar}>
      <SitesContent text={settled} includesArchived={includesArchived} canCreate={canCreate} onCreate={openCreate} />
      {isCreating && (
        <SiteFormDialog
          onClose={() => {
            setIsCreating(false);
          }}
        />
      )}
    </PageLayout>
  );
}
