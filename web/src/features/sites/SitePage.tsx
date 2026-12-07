import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { errorMessage, isApiError } from '../../api/http';
import { setSiteArchived, useSite, useSiteWrite } from '../../api/sites';
import type { Site } from '../../api/siteTypes';
import { useCurrentUser } from '../../auth/CurrentUser';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuItem } from '../../components/Menu/Menu';
import { Notice } from '../../components/Notice/Notice';
import { PageBar } from '../../components/PageBar/PageBar';
import { PageLayout } from '../../components/PageLayout/PageLayout';
import { LoadingState, RefetchErrorNotice, ErrorState } from '../../components/StatusViews/StatusViews';
import { StatusPage } from '../../components/StatusPage/StatusPage';
import { formatInstant, formatRelativeTime } from '../../domain/time';
import { NotFoundPage } from '../errors/NotFoundPage';
import { SiteDescriptionSection } from './SiteDescriptionSection';
import { SiteFormDialog } from './SiteFormDialog';
import { SiteItemsSection } from './SiteItemsSection';
import { SiteProjectsSection } from './SiteProjectsSection';
import { SiteUrl } from './SiteUrl';
import styles from './Sites.module.css';

const HTTP_NOT_FOUND = 404;
const SITES_PATH = '/sites';

function SiteNotFound() {
  return (
    <NotFoundPage
      title="找不到這個網站"
      message="網址可能打錯了，網站不存在，或是你沒有權限看它。"
      backTo={SITES_PATH}
      backLabel="回到網站清單"
    />
  );
}

/** 封存的網站：頁面上方的提示（狀態的說明，不是錯誤），旁邊是「取消封存」。 */
function ArchivedSiteNotice({ onUnarchive, isBusy }: { readonly onUnarchive: () => void; readonly isBusy: boolean }) {
  return (
    <Notice
      tone="info"
      role="none"
      actions={
        <Button size="sm" aria-disabled={isBusy || undefined} onClick={onUnarchive}>
          {isBusy ? '取消封存中…' : '取消封存'}
        </Button>
      }
    >
      這個網站已經封存：只能看，連結只能取消。
    </Notice>
  );
}

function updatedLine(site: Site): string {
  return `最後更新：${site.updatedBy.displayName}・${formatRelativeTime(site.updatedAt, Date.now())}`;
}

function useSiteMenu(site: Site) {
  const [isEditing, setIsEditing] = useState(false);
  const archive = useSiteWrite((archived: boolean) => setSiteArchived(site.number, archived));
  const isArchived = site.archivedAt !== null;
  const items: readonly MenuItem[] = isArchived
    ? [{ key: 'unarchive', label: '取消封存', onSelect: () => { archive.mutate(false); } }]
    : [
        { key: 'edit', label: '改名稱與網址', icon: 'edit', onSelect: () => { setIsEditing(true); } },
        { key: 'archive', label: '封存', onSelect: () => { archive.mutate(true); } },
      ];
  return { items, archive, isEditing, closeEditing: () => { setIsEditing(false); } };
}

type SiteMenu = ReturnType<typeof useSiteMenu>;

/**
 * 頁面上方的一組：提示（封存、重抓失敗、封存失敗）、網址、最後更新。組內是小間距，和說明、專案、項目之間才是區塊的間距，
 * 封存時第一筆內容才不會被推太遠；提示和下面的內容同一欄（說明、專案、項目同寬），沒有提示時不佔位。
 */
function SiteHead({ site, notice, menu }: { readonly site: Site; readonly notice: ReactNode; readonly menu: SiteMenu }) {
  return (
    <div className={styles.head}>
      <div className={styles.notices}>
        {notice}
        {menu.archive.isError && (
          <Notice tone="danger" onDismiss={menu.archive.reset}>
            {errorMessage(menu.archive.error)}
          </Notice>
        )}
        {site.archivedAt !== null && <ArchivedSiteNotice isBusy={menu.archive.isPending} onUnarchive={() => { menu.archive.mutate(false); }} />}
      </div>
      <div className={styles.summary}>
        {site.url !== null && <SiteUrl url={site.url} />}
        <p className={styles.muted} title={formatInstant(site.updatedAt)}>
          {updatedLine(site)}
        </p>
      </div>
    </div>
  );
}

function SiteContent({ site, notice }: { readonly site: Site; readonly notice: ReactNode }) {
  const user = useCurrentUser();
  const menu = useSiteMenu(site);
  const isArchived = site.archivedAt !== null;
  // 訪客看不到網站（伺服器已經擋），這裡只是不留下假的入口。
  const canEdit = !isArchived && user.role !== 'guest';
  const moreMenu = (
    <Menu
      menuLabel="網站的動作"
      items={menu.items}
      isDisabled={menu.archive.isPending}
      renderTrigger={(trigger) => <IconButton {...trigger} icon="more" label="網站的動作" />}
    />
  );
  return (
    <PageLayout
      variant="reading"
      bar={
        <PageBar
          title={site.name}
          crumbs={[{ label: '網站', to: SITES_PATH }]}
          titleAddon={isArchived ? <Badge>已封存</Badge> : undefined}
          actions={user.role === 'guest' ? undefined : moreMenu}
        />
      }
    >
      <div className={styles.page}>
        <SiteHead site={site} notice={notice} menu={menu} />
        <SiteDescriptionSection key={site.number} site={site} canEdit={canEdit} />
        <SiteProjectsSection site={site} canLink={canEdit} />
        <SiteItemsSection site={site} />
      </div>
      {menu.isEditing && <SiteFormDialog site={site} onClose={menu.closeEditing} />}
    </PageLayout>
  );
}

function LoadedSitePage({ number }: { readonly number: number }) {
  const query = useSite(number);
  if (query.isPending) {
    return (
      <StatusPage title="網站">
        <LoadingState label="正在載入網站…" />
      </StatusPage>
    );
  }
  if (query.isLoadingError) {
    if (isApiError(query.error) && query.error.status === HTTP_NOT_FOUND) return <SiteNotFound />;
    return (
      <StatusPage title="網站">
        <ErrorState error={query.error} title="網站載入失敗" onRetry={() => { void query.refetch(); }} />
      </StatusPage>
    );
  }
  const notice = <RefetchErrorNotice query={query} message="無法更新這個網站的最新資料，畫面上可能是舊的。" />;
  return <SiteContent key={number} site={query.data} notice={notice} />;
}

/** 網站頁（/sites/:siteNumber）：名稱、網址、說明、連結的專案與項目。編號不是正整數一律當作找不到，不送請求。 */
export function SitePage() {
  const { siteNumber = '' } = useParams();
  const number = /^[1-9]\d*$/.test(siteNumber) ? Number(siteNumber) : null;
  if (number === null || !Number.isSafeInteger(number)) return <SiteNotFound />;
  return <LoadedSitePage number={number} />;
}
