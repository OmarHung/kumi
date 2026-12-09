import { i18n } from '@lingui/core';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { SystemVersion } from '../../api/systemVersion';
import { useCancelUpgrade, useRequestUpgrade } from '../../api/systemVersion';
import { errorMessage, isApiError } from '../../api/http';
import type { UpgradeWatch } from '../../api/upgradeWatch';
import { Button } from '../../components/Button/Button';
import { ConfirmDialog } from '../../components/Dialog/ConfirmDialog';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { Notice } from '../../components/Notice/Notice';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { formatInstant } from '../../domain/time';
import { reloadPage } from '../../lib/reloadPage';
import { CopyBlock } from '../account/ConnectAgentSection';
import { CurrentStepLine, RunProgress } from './UpgradeRunViews';
import { INSTALL_STATE_TEXT, UPDATER_INSTALL_COMMAND, VOIDED_REQUEST_TEXT, WATCH_TIMEOUT_TEXT } from './systemVersionText';
import styles from './SystemVersion.module.css';

const IN_PROGRESS_CODE = 'system.upgrade_in_progress';
const MANUAL_COMMAND_HINT = 'bash scripts/ops/updater.sh upgrade <version>';
const UPDATER_STATUS_COMMAND = 'bash scripts/ops/updater.sh status';
const OPERATIONS_DOC_SECTION = 'docs/OPERATIONS.md';

function NotConfigured() {
  const { t } = useLingui();
  return (
    <Notice tone="info" title={t`主機更新程式還沒設定`} role="none">
      <div className={styles.stack}>
        <p>{t`一鍵升級要靠 Kumi 主機上的更新程式（不在容器裡）。在安裝目錄執行下面的指令，照提示做完，這裡就會出現「升級」。`}</p>
        <CopyBlock label={t`安裝更新程式的指令`} text={UPDATER_INSTALL_COMMAND} wrap />
        <p>{t`不想裝的話，也可以在主機上手動升級：先看上面「新版本」的版本號，再照 ${OPERATIONS_DOC_SECTION} 第 21 節，或在安裝目錄執行 ${MANUAL_COMMAND_HINT}。`}</p>
      </div>
    </Notice>
  );
}

function UpdaterState({ updater }: { readonly updater: SystemVersion['updater'] }) {
  const { t } = useLingui();
  if (!updater.configured) return <NotConfigured />;
  if (!updater.online) {
    const lastSeenAt = updater.lastSeenAt === null ? '' : formatInstant(updater.lastSeenAt);
    const lastSeen = updater.lastSeenAt === null ? t`還沒有連上過。` : t`最後一次看到是 ${lastSeenAt}。`;
    return (
      <Notice tone="warning" title={t`主機更新程式離線`} role="none">
        {lastSeen}
        {t`確認主機上的更新程式還在跑（在安裝目錄執行 ${UPDATER_STATUS_COMMAND}），連上之後這裡會自動更新。`}
      </Notice>
    );
  }
  if (updater.installState !== 'ready') {
    const reason = updater.installState === null ? INSTALL_STATE_TEXT.unknown : INSTALL_STATE_TEXT[updater.installState];
    return (
      <Notice tone="warning" title={t`這個安裝不能一鍵升級`} role="none">
        {t`${reason}這個安裝要手動升級。`}
      </Notice>
    );
  }
  const installedVersion = updater.installedVersion;
  return (
    <p className={styles.note}>
      {updater.installedVersion === null ? t`主機更新程式在線，安裝目錄可以一鍵升級。` : t`主機更新程式在線，安裝目錄可以一鍵升級（目前安裝 ${installedVersion}）。`}
    </p>
  );
}

interface ConfirmUpgradeProps {
  readonly version: string;
  readonly current: string;
  readonly onClose: () => void;
  /** 按下「升級」的當下：送出之後這個對話框會跟著按鈕所在的區塊一起卸載，焦點與錯誤要交給外面的區塊。 */
  readonly onSubmit: () => void;
  readonly onFailed: (error: Error) => void;
}

function ConfirmUpgrade({ version, current, onClose, onSubmit, onFailed }: ConfirmUpgradeProps) {
  const { t } = useLingui();
  const upgrade = useRequestUpgrade(onFailed);
  // 「已經有升級在進行」送出後會重讀、整個區塊換成等待中，對話框跟著消失：這個錯誤改由外面的區塊留著。
  const isConflict = isApiError(upgrade.error) && upgrade.error.code === IN_PROGRESS_CODE;
  return (
    <ConfirmDialog
      title={t`升級到 ${version}？`}
      description={t`從 ${current} 升到 ${version}。`}
      confirmLabel={t`升級`}
      pendingLabel={t`送出中…`}
      isPending={upgrade.isPending}
      error={upgrade.isError && !isConflict ? errorMessage(upgrade.error) : null}
      onConfirm={() => {
        onSubmit();
        upgrade.mutate(version, { onSuccess: onClose });
      }}
      onCancel={onClose}
    >
      <ol>
        <li>{t`先備份資料（升級前的備份）。`}</li>
        <li>{t`下載新版、切換、遷移資料庫、啟動，再確認新版正常。`}</li>
        <li>{t`期間所有人會中斷約一到三分鐘。`}</li>
        <li>{t`失敗時會自動退回上一版的程式；但新版已經改過的資料表不會退回，需要時要從升級前的備份還原。`}</li>
      </ol>
    </ConfirmDialog>
  );
}

/** 等待中的提示：送出升級之後按鈕不見，焦點移到這裡（只有那一次，不搶別人按的要求）。 */
function PendingNotice({ pending, focusRequestedRef }: { readonly pending: NonNullable<SystemVersion['updater']['pending']>; readonly focusRequestedRef: RefObject<boolean> }) {
  const { t } = useLingui();
  const noticeRef = useRef<HTMLDivElement>(null);
  const { version, requestedBy, requestedAt } = pending;
  const requesterName = requestedBy.name;
  const requestedTime = formatInstant(requestedAt);
  useEffect(() => {
    if (!focusRequestedRef.current) return;
    focusRequestedRef.current = false;
    noticeRef.current?.focus();
  }, [focusRequestedRef]);
  return (
    <Notice ref={noticeRef} tabIndex={-1} tone="info" title={t`等待主機接手`} role="none">
      {t`已送出升級到 ${version} 的要求（${requesterName}，${requestedTime}）。等主機上的更新程式接手，最多等兩分鐘，逾時會作廢。`}
    </Notice>
  );
}

function CancelRequest({ onCancelled }: { readonly onCancelled: () => void }) {
  const { t } = useLingui();
  const cancel = useCancelUpgrade(onCancelled);
  return (
    <div className={styles.stack}>
      <FormAlert message={cancel.isError ? errorMessage(cancel.error) : null} />
      <div>
        <Button
          disabled={cancel.isPending}
          onClick={() => {
            cancel.mutate();
          }}
        >
          {cancel.isPending ? t`取消中…` : t`取消升級`}
        </Button>
      </div>
    </div>
  );
}

interface UpgradeSectionProps {
  readonly data: SystemVersion;
  /** 頁面一開始載入時的版本：之後變了，就是升級完了、網頁還是舊的。 */
  readonly loadedVersion: string;
  readonly isRestarting: boolean;
  /** 頁面對這一次升級的追蹤（api 重新啟動後狀態會先空一陣子，要靠它知道還在等結果）。 */
  readonly watch: UpgradeWatch;
  readonly onCancelled: () => void;
}

interface IdleActionsProps {
  readonly data: SystemVersion;
  readonly onSubmit: () => void;
  readonly onFailed: (error: Error) => void;
}

/** 沒有等待中也沒有執行中時：更新程式的狀態，和（能升級時的）「升級到 X」。 */
function IdleActions({ data, onSubmit, onFailed }: IdleActionsProps) {
  const { t } = useLingui();
  const { updater, releases, current } = data;
  const [isConfirming, setIsConfirming] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const target = releases.newer.at(0);
  const targetVersion = target?.version ?? '';
  const isReady = updater.configured && updater.online && updater.installState === 'ready';
  const close = () => {
    setIsConfirming(false);
    buttonRef.current?.focus();
  };
  return (
    <>
      <UpdaterState updater={updater} />
      {isReady && target === undefined && <p className={styles.note}>{t`目前沒有可以升級的新版本。`}</p>}
      {isReady && target !== undefined && !releases.checkEnabled && <p className={styles.note}>{t`版本檢查關閉時不能一鍵升級。`}</p>}
      {isReady && target !== undefined && releases.checkEnabled && (
        <div>
          <Button
            ref={buttonRef}
            variant="primary"
            onClick={() => {
              setIsConfirming(true);
            }}
          >
            {t`升級到 ${targetVersion}`}
          </Button>
        </div>
      )}
      {isConfirming && target !== undefined && <ConfirmUpgrade version={target.version} current={current.version} onClose={close} onSubmit={onSubmit} onFailed={onFailed} />}
    </>
  );
}

/**
 * 升級：更新程式的狀態、「升級到 X」、等待中、執行中、重新啟動與升級完的提示。
 * 進度的文字都放在一個一直存在的 role="status" 容器裡、只換內容，報讀軟體才唸得到（條件式才掛上的 live region 不可靠）。
 */
export function UpgradeSection({ data, loadedVersion, isRestarting, watch, onCancelled }: UpgradeSectionProps) {
  const { t } = useLingui();
  const { updater, current } = data;
  const run = updater.run;
  const currentVersion = current.version;
  const isRunning = run?.state === 'running';
  const focusPending = useRef(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const isWaitingForResult = watch.phase === 'watching' && updater.pending === null && !isRunning;
  const onSubmit = () => {
    focusPending.current = true;
    setConflict(null);
  };
  const onFailed = (error: Error) => {
    focusPending.current = false;
    if (isApiError(error) && error.code === IN_PROGRESS_CODE) setConflict(errorMessage(error));
  };
  return (
    <SettingsSection title={t`升級`} description={<p>{t`由主機上的更新程式執行：先備份，再下載、切換、遷移、啟動、確認。只能升到比目前新的發行版。`}</p>}>
      <div className={styles.stack}>
        <FormAlert message={conflict} />
        <div role="status" className={styles.live}>
          {isRestarting && <Notice tone="info" role="none">{t`Kumi 正在重新啟動…完成後這個頁面會自動接上，不用重新整理。`}</Notice>}
          {current.version !== loadedVersion && (
            <Notice tone="success" role="none" actions={<Button variant="primary" onClick={reloadPage}>{t`重新整理頁面`}</Button>}>
              {t`已升級到 ${currentVersion}，重新整理頁面以載入新版的網頁。`}
            </Notice>
          )}
          {updater.pending !== null && <PendingNotice pending={updater.pending} focusRequestedRef={focusPending} />}
          {isWaitingForResult && (
            <Notice tone="info" title={t`等待升級的結果`} role="none">
              {t`主機更新程式回報之後，這裡會顯示結果（成功、退回或失敗）。Kumi 重新啟動期間可能要等幾秒。`}
            </Notice>
          )}
          {watch.phase === 'voided' && updater.pending === null && !isRunning && (
            <Notice tone="warning" title={t`主機沒有接手`} role="none">{i18n._(VOIDED_REQUEST_TEXT)}</Notice>
          )}
          {watch.phase === 'timedOut' && <Notice tone="warning" title={t`沒有收到結果`} role="none">{i18n._(WATCH_TIMEOUT_TEXT)}</Notice>}
          <CurrentStepLine run={run} />
        </div>
        {updater.pending !== null && <CancelRequest onCancelled={onCancelled} />}
        {isRunning && <RunProgress run={run} isUpdaterStalled={!updater.online && !isRestarting} />}
        {updater.pending === null && !isRunning && !isWaitingForResult && <IdleActions data={data} onSubmit={onSubmit} onFailed={onFailed} />}
      </div>
    </SettingsSection>
  );
}
