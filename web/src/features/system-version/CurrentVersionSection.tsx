import { useLingui } from '@lingui/react/macro';
import type { CurrentVersion } from '../../api/systemVersion';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { formatInstant } from '../../domain/time';
import styles from './SystemVersion.module.css';

/**
 * 目前的版本：版本號與更新時間。提交編號與建置方式對一般的擁有者沒有意義，不顯示（API 照樣回傳，排查時用）；
 * 只有本機建置時加一行說明，因為那時版本號不代表確切的程式碼。
 */
export function CurrentVersionSection({ current }: { readonly current: CurrentVersion }) {
  const { t } = useLingui();
  const localBuildNote = current.dirty
    ? t`本機建置：用 deploy-local.sh 從原始碼自己建的版本，版本號之後可能還有沒發行的改動。建置時有未提交的修改。`
    : t`本機建置：用 deploy-local.sh 從原始碼自己建的版本，版本號之後可能還有沒發行的改動。`;
  return (
    <SettingsSection title={t`目前的版本`} description={t`這個伺服器正在跑的版本。`} isContentStart>
      <div className={styles.stack}>
        <p className={styles.figure}>{`Kumi ${current.version}`}</p>
        {current.build === 'local' && <p className={styles.note}>{localBuildNote}</p>}
        <dl className={styles.facts}>
          <dt>{t`更新時間`}</dt>
          <dd>{current.updatedAt === null ? t`不明` : formatInstant(current.updatedAt)}</dd>
        </dl>
      </div>
    </SettingsSection>
  );
}
