import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import type { UpgradeRun, UpgradeStep } from '../../api/systemVersion';
import { Notice, type NoticeTone } from '../../components/Notice/Notice';
import { formatInstant } from '../../domain/time';
import { lazyLabels } from '../../i18n/lazyLabels';
import { RUN_STATE_TEXT, runErrorText, STALLED_UPDATER_TEXT, STEP_TEXT, UPGRADE_STEPS } from './systemVersionText';
import styles from './SystemVersion.module.css';

type StepStatus = 'done' | 'current' | 'todo' | 'failed' | 'skipped';

const STEP_STATUS_TEXT = lazyLabels<StepStatus>({
  done: msg({ message: '完成', context: '升級步驟的狀態' }),
  current: msg({ message: '進行中', context: '升級步驟的狀態' }),
  todo: msg({ message: '等待', context: '升級步驟的狀態' }),
  failed: msg({ message: '失敗', context: '升級步驟的狀態' }),
  skipped: msg({ message: '未執行', context: '升級步驟的狀態' }),
});

/** 退回時失敗的是哪一段：由錯誤代碼知道（其他代碼不知道是哪一段）。 */
const FAILED_STEP_OF_ERROR: ReadonlyMap<string, UpgradeStep> = new Map([
  ['deploy_failed', 'deploy'],
  ['verify_failed', 'verify'],
]);

function stepsOf(run: UpgradeRun): readonly UpgradeStep[] {
  if (run.step !== 'rollback') return UPGRADE_STEPS;
  // 不知道失敗在哪一段時，只顯示「退回上一版」：前面的步驟標「完成」會不準。
  const failed = run.error === null ? undefined : FAILED_STEP_OF_ERROR.get(run.error);
  return failed === undefined ? ['rollback'] : [...UPGRADE_STEPS.slice(0, UPGRADE_STEPS.indexOf(failed) + 1), 'rollback'];
}

function statusOf(run: UpgradeRun, steps: readonly UpgradeStep[], index: number): StepStatus {
  const step = steps[index];
  if (run.step === 'rollback') {
    if (step === 'rollback') return 'current';
    return index === steps.length - 2 ? 'failed' : 'done';
  }
  const currentIndex = run.step === null ? -1 : steps.indexOf(run.step);
  if (index < currentIndex) return 'done';
  return index === currentIndex ? 'current' : 'todo';
}

/** 一直存在的 live region：目前的步驟（內容隨步驟換，報讀軟體才會唸）。放在 role="status" 的容器裡。 */
export function CurrentStepLine({ run }: { readonly run: UpgradeRun | null }) {
  const { t } = useLingui();
  if (run === null || run.state !== 'running') return null;
  const stepText = run.step === null ? t`準備中` : STEP_TEXT[run.step];
  return <p>{t`目前步驟：${stepText}`}</p>;
}

/** 執行中：步驟清單，目前的步驟用文字標出（不只靠顏色）。 */
export function RunProgress({ run, isUpdaterStalled }: { readonly run: UpgradeRun; readonly isUpdaterStalled: boolean }) {
  const { t } = useLingui();
  const steps = stepsOf(run);
  const { fromVersion, toVersion } = run;
  return (
    <div className={styles.stack}>
      <p className={styles.figure}>{t`正在升級：${fromVersion} → ${toVersion}`}</p>
      <p className={styles.note}>{t`期間所有人會中斷一到三分鐘，這個頁面會自動重新連線。`}</p>
      {isUpdaterStalled && (
        <Notice tone="warning" title={t`主機更新程式沒有回應`} role="none">
          {i18n._(STALLED_UPDATER_TEXT)}
        </Notice>
      )}
      <ol className={styles.steps} aria-label={t`升級的步驟`}>
        {steps.map((step, index) => {
          const status = statusOf(run, steps, index);
          return (
            <li key={step} className={styles.step} data-status={status}>
              <span className={styles.stepMark}>{STEP_STATUS_TEXT[status]}</span>
              <span>{STEP_TEXT[step]}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const RESULT_TONE: Readonly<Record<Exclude<UpgradeRun['state'], 'running'>, NoticeTone>> = {
  succeeded: 'success',
  rolled_back: 'warning',
  failed: 'danger',
  rejected: 'info',
};

const OPERATIONS_DOC = 'docs/OPERATIONS.md';

/** 一次已結束的升級：結果、原因（代碼翻成中文）、升級前的備份檔名。 */
export function RunResult({ run }: { readonly run: UpgradeRun }) {
  const { t } = useLingui();
  if (run.state === 'running') return null;
  const { backupFile, fromVersion, toVersion } = run;
  const startedAt = formatInstant(run.startedAt);
  const finishedAt = run.finishedAt === null ? null : formatInstant(run.finishedAt);
  let headline: string;
  switch (run.state) {
    case 'succeeded':
      headline = t`已升級到 ${toVersion}。`;
      break;
    case 'rolled_back':
      headline = t`升級到 ${toVersion} 失敗，已自動退回 ${fromVersion} 的程式。`;
      break;
    case 'failed':
      headline = t`升級到 ${toVersion} 失敗，需要人到主機上處理。`;
      break;
    default:
      headline = t`沒有開始升級到 ${toVersion}：什麼都沒有改。`;
  }
  const errorText = run.error === null ? null : runErrorText(run.error);
  const hasDataRisk = run.state === 'rolled_back' || run.state === 'failed';
  return (
    <div className={styles.stack}>
      <Notice tone={RESULT_TONE[run.state]} title={RUN_STATE_TEXT[run.state]} role="none">
        {headline}
      </Notice>
      {errorText !== null && <p>{t`原因：${errorText}`}</p>}
      {hasDataRisk && <p>{t`新版已經改過的資料表不會退回；如果舊版跟不上，要從升級前的備份還原（${OPERATIONS_DOC}）。`}</p>}
      {backupFile !== null && (
        <p>
          <Trans>
            升級前的備份：<code className={styles.mono}>{backupFile}</code>
          </Trans>
        </p>
      )}
      <p className={styles.note}>{finishedAt === null ? t`${fromVersion} → ${toVersion}・開始於 ${startedAt}` : t`${fromVersion} → ${toVersion}・開始於 ${startedAt}・結束於 ${finishedAt}`}</p>
    </div>
  );
}
