import { useLingui } from '@lingui/react/macro';
import { useId, useState } from 'react';
import type { ReleaseInfo, ReleaseStatus } from '../../api/systemVersion';
import { useCheckSystemVersion } from '../../api/systemVersion';
import { errorMessage } from '../../api/http';
import { Button } from '../../components/Button/Button';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { Icon } from '../../components/Icon/Icon';
import { Markdown } from '../../components/Markdown/Markdown';
import { Notice } from '../../components/Notice/Notice';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { formatInstant, formatRelativeTime } from '../../domain/time';
import { isNavigableUrl } from '../../lib/navigableUrl';
import { formatReleaseDate, withoutRepeatedTitle } from './releaseNotes';
import { CHECK_ERROR_TEXT } from './systemVersionText';
import styles from './SystemVersion.module.css';

const NO_MENTIONS: ReadonlyMap<string, string> = new Map();

function ReleaseItem({ release, isInitiallyOpen }: { readonly release: ReleaseInfo; readonly isInitiallyOpen: boolean }) {
  const { t } = useLingui();
  const [isOpen, setIsOpen] = useState(isInitiallyOpen);
  const bodyId = useId();
  const notes = withoutRepeatedTitle(release.notes, release.version);
  const version = release.version;
  const publishedDate = formatReleaseDate(release.publishedAt);
  return (
    <li className={styles.release}>
      <div className={styles.releaseHeader}>
        <h3 className={styles.releaseTitle}>{release.name === '' ? `Kumi ${release.version}` : release.name}</h3>
        <span className={styles.note}>{t`${publishedDate} 發布`}</span>
        {isNavigableUrl(release.url) && (
          // 看得到的字一樣，名稱帶版本號：好幾版時報讀軟體分得開。
          <a className={styles.releaseLink} href={release.url} target="_blank" rel="noreferrer" aria-label={t`在 GitHub 上看 ${version}`}>
            {t`在 GitHub 上看`}
          </a>
        )}
      </div>
      <div>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => {
            setIsOpen((open) => !open);
          }}
        >
          <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} />
          {t`${version} 的說明`}
        </Button>
      </div>
      <div id={bodyId} className={styles.releaseNotes} hidden={!isOpen}>
        {isOpen && (notes.trim() === '' ? <p className={styles.note}>{t`這一版沒有寫說明。`}</p> : <Markdown text={notes} size="sm" mentionNames={NO_MENTIONS} hasAttachments={false} linkHosts="always" />)}
      </div>
    </li>
  );
}

function Status({ releases, current }: { readonly releases: ReleaseStatus; readonly current: string }) {
  const { t } = useLingui();
  const checkDisabledSetting = 'Updates__CheckEnabled=false';
  const newerCount = releases.newer.length;
  if (!releases.checkEnabled) {
    return <Notice tone="info" role="none">{t`版本檢查已關閉（設定 ${checkDisabledSetting}），不會問 GitHub 有沒有新版，也不能一鍵升級。`}</Notice>;
  }
  if (releases.checkError !== null) {
    return <Notice tone="warning" role="none">{CHECK_ERROR_TEXT[releases.checkError]}</Notice>;
  }
  if (releases.checkedAt === null) {
    return <p className={styles.note}>{t`還沒有檢查過。伺服器啟動一分鐘後會自動檢查，也可以按「立即檢查」。`}</p>;
  }
  if (releases.newer.length === 0) {
    return <p>{t`目前的 ${current} 已經是最新版本。`}</p>;
  }
  return (
    <>
      <Notice tone="info" role="none">{t`有 ${newerCount} 個比 ${current} 新的版本。`}</Notice>
      <ul className={styles.releases} aria-label={t`新版本`}>
        {releases.newer.map((release, index) => (
          <ReleaseItem key={release.version} release={release} isInitiallyOpen={index === 0} />
        ))}
      </ul>
    </>
  );
}

/** 新版本：上次檢查的時間、「立即檢查」、比目前新的每一版（說明用 Markdown，可以收合）。 */
export function ReleasesSection({ releases, current, now }: { readonly releases: ReleaseStatus; readonly current: string; readonly now: number }) {
  const { t } = useLingui();
  const check = useCheckSystemVersion();
  const relativeTime = releases.checkedAt === null ? '' : formatRelativeTime(releases.checkedAt, now);
  const absoluteTime = releases.checkedAt === null ? '' : formatInstant(releases.checkedAt);
  const checkedText = releases.checkedAt === null ? t`還沒檢查過` : t`上次檢查：${relativeTime}（${absoluteTime}）`;
  return (
    <SettingsSection title={t`新版本`} description={<p>{t`Kumi 每 12 小時向 GitHub 查一次有沒有新的發行版；查詢不帶任何你們的資料。`}</p>}>
      <div className={styles.stack}>
        <div className={styles.actions}>
          <Button
            disabled={!releases.checkEnabled || check.isPending}
            onClick={() => {
              check.mutate();
            }}
          >
            {check.isPending ? t`檢查中…` : t`立即檢查`}
          </Button>
          <span className={styles.note}>{checkedText}</span>
        </div>
        <FormAlert message={check.isError ? errorMessage(check.error) : null} />
        <Status releases={releases} current={current} />
        {isNavigableUrl(releases.releasesUrl) && (
          <p className={styles.note}>
            <a href={releases.releasesUrl} target="_blank" rel="noreferrer">
              {t`在 GitHub 上看所有發行版`}
            </a>
          </p>
        )}
      </div>
    </SettingsSection>
  );
}
