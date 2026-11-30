import type { CurrentVersion } from '../../api/systemVersion';
import { Badge } from '../../components/Badge/Badge';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { formatInstant } from '../../domain/time';
import { shortCommit } from './systemVersionText';
import styles from './SystemVersion.module.css';

/** 目前的版本：版本號、提交、日期、發行版或本機建置。 */
export function CurrentVersionSection({ current }: { readonly current: CurrentVersion }) {
  return (
    <SettingsSection title="目前的版本" description="這個伺服器正在跑的版本。" isContentStart>
      <div className={styles.stack}>
        <p className={styles.figure}>{`Kumi ${current.version}`}</p>
        <dl className={styles.facts}>
          <dt>建置</dt>
          <dd>
            {current.build === 'release' ? '發行版' : '本機建置'}
            {current.dirty && <> <Badge tone="warning">有未提交的修改</Badge></>}
          </dd>
          <dt>提交</dt>
          <dd className={styles.mono}>{current.commit === null ? '不明' : shortCommit(current.commit)}</dd>
          <dt>提交日期</dt>
          <dd>{current.sourceDate === null ? '不明' : formatInstant(current.sourceDate)}</dd>
        </dl>
      </div>
    </SettingsSection>
  );
}
