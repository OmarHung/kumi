import { useId, useRef, type RefObject } from 'react';
import { useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import { errorMessage } from '../../api/http';
import { useProjects } from '../../api/queries';
import { linkSiteProject, unlinkSiteProject, useSiteWrite } from '../../api/sites';
import type { Site, SiteProjectLink } from '../../api/siteTypes';
import { Badge } from '../../components/Badge/Badge';
import { IconButton } from '../../components/IconButton/IconButton';
import { List, ListRow } from '../../components/List/List';
import { Notice } from '../../components/Notice/Notice';
import { Select } from '../../components/Select/Select';
import { projectPagePath } from '../work-items/itemLinks';
import { UNLINK_ATTRIBUTE, useUnlinkFocus } from './useUnlinkFocus';
import { linkProjectErrorMessage } from './siteErrors';
import styles from './Sites.module.css';

interface Props {
  readonly site: Site;
  /** 封存的網站不能連結新的專案（取消連結照樣可以）。 */
  readonly canLink: boolean;
}

function ProjectRow({ project, onUnlink, isBusy }: { readonly project: SiteProjectLink; readonly onUnlink: () => void; readonly isBusy: boolean }) {
  const { t } = useLingui();
  const projectKey = project.key;
  return (
    <ListRow
      title={
        <Link to={projectPagePath(project.key)} className={styles.siteLink}>
          <span className={styles.code}>{project.key}</span> {project.name}
        </Link>
      }
      titleText={`${project.key} ${project.name}`}
      meta={project.isArchived ? [{ key: 'archived', content: <Badge>{t`已封存`}</Badge> }] : undefined}
      trailing={
        project.canUnlink ? (
          <IconButton
            icon="close"
            size="sm"
            label={t`取消連結專案 ${projectKey}`}
            aria-disabled={isBusy || undefined}
            {...{ [UNLINK_ATTRIBUTE]: project.key }}
            onClick={() => {
              if (!isBusy) onUnlink();
            }}
          />
        ) : undefined
      }
    />
  );
}

interface PickerProps {
  readonly site: Site;
  readonly onPick: (key: string) => void;
  readonly isBusy: boolean;
  readonly pickerRef: RefObject<HTMLButtonElement | null>;
  /** 選了最後一個之後選單會消失：先把焦點放到這裡（區塊標題）。 */
  readonly emptiedFocusRef: RefObject<HTMLElement | null>;
}

/** 「連結專案」：看得到、還沒連的專案；選了就連上（一步）。送出中用 aria-disabled 而不是 disabled（焦點才留得住）。 */
function LinkProjectPicker({ site, onPick, isBusy, pickerRef, emptiedFocusRef }: PickerProps) {
  const { t } = useLingui();
  const projects = useProjects();
  const linked = new Set(site.projects.map((project) => project.key));
  const options = (projects.data ?? [])
    .filter((project) => !linked.has(project.key))
    .map((project) => ({ value: project.key, label: `${project.key} ${project.name}` }));
  return (
    <Select
      ref={pickerRef}
      aria-label={t`連結專案`}
      size="sm"
      width="content"
      value=""
      options={options}
      display={<span>{t`連結專案`}</span>}
      showChevron
      aria-busy={isBusy}
      aria-disabled={isBusy || undefined}
      onChange={(key) => {
        if (isBusy) return;
        if (options.length === 1) emptiedFocusRef.current?.focus();
        onPick(key);
      }}
    />
  );
}

interface WriteNoticesProps {
  readonly linkError: string | null;
  readonly unlinkError: string | null;
  readonly onDismissLink: () => void;
  readonly onDismissUnlink: () => void;
}

function WriteNotices({ linkError, unlinkError, onDismissLink, onDismissUnlink }: WriteNoticesProps) {
  return (
    <>
      {linkError !== null && (
        <Notice tone="danger" onDismiss={onDismissLink}>
          {linkError}
        </Notice>
      )}
      {unlinkError !== null && (
        <Notice tone="danger" onDismiss={onDismissUnlink}>
          {unlinkError}
        </Notice>
      )}
    </>
  );
}

interface HeaderProps {
  readonly site: Site;
  readonly canLink: boolean;
  readonly isBusy: boolean;
  readonly headingId: string;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly pickerRef: RefObject<HTMLButtonElement | null>;
  readonly onPick: (key: string) => void;
}

/** 標題列：標題（取消連結之後焦點的最後去處，tabIndex -1）與「連結專案」。 */
function ProjectsHeader({ site, canLink, isBusy, headingId, headingRef, pickerRef, onPick }: HeaderProps) {
  const { t } = useLingui();
  return (
    <div className={styles.sectionHeader}>
      <h2 ref={headingRef} id={headingId} className={styles.sectionHeading} tabIndex={-1}>
        {t`專案`}
      </h2>
      {canLink && <LinkProjectPicker site={site} isBusy={isBusy} pickerRef={pickerRef} emptiedFocusRef={headingRef} onPick={onPick} />}
    </div>
  );
}

/** 網站頁的「專案」區：連結的專案、取消連結、連結新的。 */
export function SiteProjectsSection({ site, canLink }: Props) {
  const { t } = useLingui();
  const headingId = useId();
  const link = useSiteWrite((projectKey: string) => linkSiteProject(site.number, projectKey));
  const unlink = useSiteWrite((projectKey: string) => unlinkSiteProject(site.number, projectKey));
  const isBusy = link.isPending || unlink.isPending;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pickerRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLElement>(null);
  const focus = useUnlinkFocus(containerRef, site.projects.map((project) => project.key));
  return (
    <section ref={containerRef} className={styles.section} aria-labelledby={headingId}>
      <ProjectsHeader
        site={site}
        canLink={canLink}
        isBusy={isBusy}
        headingId={headingId}
        headingRef={headingRef}
        pickerRef={pickerRef}
        onPick={(key) => {
          unlink.reset();
          link.mutate(key);
        }}
      />
      <WriteNotices linkError={link.isError ? linkProjectErrorMessage(link.error) : null} unlinkError={unlink.isError ? errorMessage(unlink.error) : null} onDismissLink={link.reset} onDismissUnlink={unlink.reset} />
      {site.projects.length === 0 ? (
        <p className={styles.muted}>{t`還沒有連結的專案。`}</p>
      ) : (
        <List label={t`連結的專案`}>
          {site.projects.map((project) => (
            <ProjectRow
              key={project.key}
              project={project}
              isBusy={isBusy}
              onUnlink={() => {
                link.reset();
                focus.begin(project.key, [pickerRef, headingRef]);
                unlink.mutate(project.key, { onSuccess: focus.onSuccess });
              }}
            />
          ))}
        </List>
      )}
    </section>
  );
}
