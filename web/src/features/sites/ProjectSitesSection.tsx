import { useId, useRef, useState, type RefObject } from 'react';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import type { UseQueryResult } from '@tanstack/react-query';
import { errorMessage, isApiError } from '../../api/http';
import { useProjectDescription } from '../../api/projectDescription';
import { linkSiteProject, sitePagePath, unlinkSiteProject, useProjectSites, useSiteWrite, useSites } from '../../api/sites';
import type { SiteListEntry, SiteRef } from '../../api/siteTypes';
import { useCurrentUser } from '../../auth/CurrentUser';
import { Badge } from '../../components/Badge/Badge';
import { Button } from '../../components/Button/Button';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { IconButton } from '../../components/IconButton/IconButton';
import { CreateSiteDialog } from './CreateSiteDialog';
import { SiteLinkPicker } from './SiteLinkPicker';
import { SiteUrl } from './SiteUrl';
import { UNLINK_ATTRIBUTE, useUnlinkFocus } from './useUnlinkFocus';
import styles from './ProjectSitesSection.module.css';

const FORBIDDEN = 'knowledge.forbidden';

interface ProjectSitesSectionProps {
  readonly projectKey: string;
  readonly projectName: string;
  /** project.manage：連結、取消連結與建立網站。封存的專案也一樣（網站上線之後還在跑）。 */
  readonly canManage: boolean;
  /** 這個專案連的網站與（能管理時）組織的網站清單：資訊頁先查好，兩個都載入完才一起畫（useProjectSitesData）。 */
  readonly data: ProjectSitesData;
}

export interface ProjectSitesData {
  /** 還在等：資訊頁等網站區與專案說明一起載入完才畫內容，載入後才長出來的一區會把說明往下推。 */
  readonly isPending: boolean;
  readonly sites: UseQueryResult<readonly SiteRef[]>;
  readonly all: UseQueryResult<readonly SiteListEntry[]>;
}

/**
 * 資訊頁的「網站」區要用的查詢。訪客不查；沒有 project.manage 的人不查組織的清單（沒有東西能連）。
 * 讀不到也算載入完（失敗的處理在畫面上：能管理的人看到重試，其他人當作沒有）。
 */
export function useProjectSitesData(projectKey: string, canManage: boolean): ProjectSitesData {
  const isGuest = useCurrentUser().role === 'guest';
  const sites = useProjectSites(projectKey, { enabled: !isGuest });
  const all = useSites({}, { enabled: canManage && !isGuest });
  return { isPending: !isGuest && (sites.isPending || (canManage && all.isPending)), sites, all };
}

function SiteRow({ site, onUnlink, isBusy }: { readonly site: SiteRef; readonly onUnlink?: () => void; readonly isBusy: boolean }) {
  const { t } = useLingui();
  const siteName = site.name;
  return (
    <li className={styles.row}>
      <Link to={sitePagePath(site.number)} className={styles.name}>
        {site.name}
      </Link>
      {site.archivedAt !== null && <Badge>{t`已封存`}</Badge>}
      {site.url !== null && <SiteUrl url={site.url} className={styles.url} textClassName={styles.urlText} showsIcon />}
      {onUnlink !== undefined && (
        <IconButton
          icon="close"
          size="sm"
          label={t`取消連結 ${siteName}`}
          className={styles.unlink}
          aria-disabled={isBusy || undefined}
          {...{ [UNLINK_ATTRIBUTE]: String(site.number) }}
          onClick={isBusy ? undefined : onUnlink}
        />
      )}
    </li>
  );
}

function writeError(error: unknown): string {
  return isApiError(error) && error.code === FORBIDDEN ? t`要有這個專案的管理權限才能連結，請專案管理者連。` : errorMessage(error);
}

interface ContentProps {
  readonly projectKey: string;
  readonly projectName: string;
  readonly canManage: boolean;
  readonly linked: readonly SiteRef[];
  readonly all: UseQueryResult<readonly SiteListEntry[]>;
  readonly focus: ReturnType<typeof useUnlinkFocus>;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}

function useSiteLinking(projectKey: string, focus: ReturnType<typeof useUnlinkFocus>, fallbacks: readonly RefObject<HTMLElement | null>[]) {
  const link = useSiteWrite((site: SiteRef) => linkSiteProject(site.number, projectKey));
  const unlink = useSiteWrite((site: SiteRef) => unlinkSiteProject(site.number, projectKey));
  const isBusy = link.isPending || unlink.isPending;
  return {
    isBusy,
    error: link.error ?? unlink.error,
    // 送出中不用 disabled（焦點會掉到頁面本體），所以處理函式自己擋重複送出。
    link: (site: SiteRef) => {
      if (isBusy) return;
      unlink.reset();
      link.mutate(site);
    },
    unlink: (site: SiteRef) => {
      if (isBusy) return;
      link.reset();
      focus.begin(String(site.number), fallbacks);
      unlink.mutate(site, { onSuccess: focus.onSuccess });
    },
  };
}

/** 連結的網站，一個一列；能管理的人每列多一個取消連結。 */
function LinkedSites({ linked, canManage, linking }: { readonly linked: readonly SiteRef[]; readonly canManage: boolean; readonly linking: ReturnType<typeof useSiteLinking> }) {
  const { t } = useLingui();
  if (linked.length === 0) return <p className={styles.empty}>{t`還沒有連結的網站。`}</p>;
  return (
    <ul className={styles.list}>
      {linked.map((site) => (
        <SiteRow
          key={site.number}
          site={site}
          isBusy={linking.isBusy}
          onUnlink={
            canManage
              ? () => {
                  linking.unlink(site);
                }
              : undefined
          }
        />
      ))}
    </ul>
  );
}

function SitesContent({ projectKey, projectName, canManage, linked, all, focus, headingRef }: ContentProps) {
  const { t } = useLingui();
  const description = useProjectDescription(projectKey);
  const [isCreating, setIsCreating] = useState(false);
  const pickerRef = useRef<HTMLButtonElement>(null);
  const linking = useSiteLinking(projectKey, focus, [pickerRef, headingRef]);
  const linkedNumbers = new Set(linked.map((site) => site.number));
  const candidates = (all.data ?? []).filter((site) => site.archivedAt === null && !linkedNumbers.has(site.number));
  return (
    <>
      <LinkedSites linked={linked} canManage={canManage} linking={linking} />
      <FormAlert message={linking.error === null ? null : writeError(linking.error)} />
      {canManage && (
        <div className={styles.actions}>
          <SiteLinkPicker ref={pickerRef} candidates={candidates} isBusy={linking.isBusy} emptiedFocusRef={headingRef} onPick={linking.link} />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setIsCreating(true);
            }}
          >
            {t`建立網站`}
          </Button>
        </div>
      )}
      {isCreating && (
        <CreateSiteDialog
          projectKey={projectKey}
          projectName={projectName}
          projectDescription={description.data?.text ?? null}
          onClose={() => {
            setIsCreating(false);
          }}
        />
      )}
    </>
  );
}

/**
 * 資訊頁的「網站」區（專案說明上面）：這個專案連到哪些網站。訪客不顯示；沒有連結又不能管理時整區不顯示。
 * 讀不到時：能管理的人看到說明與重試，其他人就當作沒有（不用錯誤擋住下面的專案說明）。
 * 查詢由資訊頁先查好（useProjectSitesData）、和專案說明一起載入完才畫，這一區不會事後長出來。
 */
export function ProjectSitesSection({ data, ...props }: ProjectSitesSectionProps) {
  const { t } = useLingui();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isGuest = useCurrentUser().role === 'guest';
  const { sites, all } = data;
  const containerRef = useRef<HTMLElement>(null);
  const focus = useUnlinkFocus(containerRef, (sites.data ?? []).map((site) => String(site.number)));
  if (isGuest || sites.isPending) return null;
  const isHidden = sites.isLoadingError ? !props.canManage : sites.data.length === 0 && !props.canManage;
  if (isHidden) return null;
  return (
    <section ref={containerRef} className={styles.section} aria-labelledby={headingId}>
      <h2 ref={headingRef} id={headingId} className={styles.heading} tabIndex={-1}>
        {t`網站`}
      </h2>
      {sites.isLoadingError ? (
        <p className={styles.empty}>
          {t`網站讀不到。`}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              void sites.refetch();
            }}
          >
            {t`重試`}
          </Button>
        </p>
      ) : (
        <SitesContent {...props} linked={sites.data} all={all} focus={focus} headingRef={headingRef} />
      )}
    </section>
  );
}
