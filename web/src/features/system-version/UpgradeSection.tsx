import { useRef, useState } from 'react';
import type { SystemVersion } from '../../api/systemVersion';
import { useCancelUpgrade, useRequestUpgrade } from '../../api/systemVersion';
import { errorMessage } from '../../api/http';
import { Button } from '../../components/Button/Button';
import { ConfirmDialog } from '../../components/Dialog/ConfirmDialog';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { Notice } from '../../components/Notice/Notice';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { formatInstant } from '../../domain/time';
import { reloadPage } from '../../lib/reloadPage';
import { CopyBlock } from '../account/ConnectAgentSection';
import { RunProgress } from './UpgradeRunViews';
import { INSTALL_STATE_TEXT, UPDATER_INSTALL_COMMAND } from './systemVersionText';
import styles from './SystemVersion.module.css';

const MANUAL_COMMAND_HINT = 'bash scripts/ops/updater.sh upgrade <版本>';

function NotConfigured() {
  return (
    <Notice tone="info" title="主機更新程式還沒設定" role="none">
      <div className={styles.stack}>
        <p>一鍵升級要靠 Kumi 主機上的更新程式（不在容器裡）。在安裝目錄執行下面的指令，照提示做完，這裡就會出現「升級」。</p>
        <CopyBlock label="安裝更新程式的指令" text={UPDATER_INSTALL_COMMAND} wrap />
        <p>不想裝的話，也可以在主機上手動升級：先看上面「新版本」的版本號，再照 docs/DEPLOYMENT.md 的升級步驟，或在安裝目錄執行 {MANUAL_COMMAND_HINT}。</p>
      </div>
    </Notice>
  );
}

function UpdaterState({ updater }: { readonly updater: SystemVersion['updater'] }) {
  if (!updater.configured) return <NotConfigured />;
  if (!updater.online) {
    return (
      <Notice tone="warning" title="主機更新程式離線" role="none">
        {updater.lastSeenAt === null ? '還沒有連上過。' : `最後一次看到是 ${formatInstant(updater.lastSeenAt)}。`}
        確認主機上的更新程式還在跑（在安裝目錄執行 bash scripts/ops/updater.sh status），連上之後這裡會自動更新。
      </Notice>
    );
  }
  if (updater.installState !== 'ready') {
    const reason = updater.installState === null ? INSTALL_STATE_TEXT.unknown : INSTALL_STATE_TEXT[updater.installState];
    return (
      <Notice tone="warning" title="這個安裝不能一鍵升級" role="none">
        {`${reason}這個安裝要手動升級。`}
      </Notice>
    );
  }
  return (
    <p className={styles.note}>
      {`主機更新程式在線，安裝目錄可以一鍵升級${updater.installedVersion === null ? '' : `（目前安裝 ${updater.installedVersion}）`}。`}
    </p>
  );
}

function ConfirmUpgrade({ version, current, onClose }: { readonly version: string; readonly current: string; readonly onClose: () => void }) {
  const upgrade = useRequestUpgrade();
  return (
    <ConfirmDialog
      title={`升級到 ${version}？`}
      description={`從 ${current} 升到 ${version}。`}
      confirmLabel="升級"
      pendingLabel="送出中…"
      isPending={upgrade.isPending}
      error={upgrade.isError ? errorMessage(upgrade.error) : null}
      onConfirm={() => {
        upgrade.mutate(version, { onSuccess: onClose });
      }}
      onCancel={onClose}
    >
      <ol>
        <li>先備份資料（升級前的備份）。</li>
        <li>下載新版、切換、遷移資料庫、啟動，再確認新版正常。</li>
        <li>期間所有人會中斷約一到三分鐘。</li>
        <li>失敗時會自動退回上一版的程式；但新版已經改過的資料表不會退回，需要時要從升級前的備份還原。</li>
      </ol>
    </ConfirmDialog>
  );
}

function PendingRequest({ pending }: { readonly pending: NonNullable<SystemVersion['updater']['pending']> }) {
  const cancel = useCancelUpgrade();
  return (
    <div className={styles.stack}>
      <Notice tone="info" title="等待主機接手" role="status">
        {`已送出升級到 ${pending.version} 的要求（${pending.requestedBy.name}，${formatInstant(pending.requestedAt)}）。等主機上的更新程式接手，最多等兩分鐘，逾時會作廢。`}
      </Notice>
      <FormAlert message={cancel.isError ? errorMessage(cancel.error) : null} />
      <div>
        <Button
          disabled={cancel.isPending}
          onClick={() => {
            cancel.mutate();
          }}
        >
          {cancel.isPending ? '取消中…' : '取消升級'}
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
}

/** 沒有等待中也沒有執行中時：更新程式的狀態，和（能升級時的）「升級到 X」。 */
function IdleActions({ data }: { readonly data: SystemVersion }) {
  const { updater, releases, current } = data;
  const [isConfirming, setIsConfirming] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const target = releases.newer.at(0);
  const isReady = updater.configured && updater.online && updater.installState === 'ready';
  const close = () => {
    setIsConfirming(false);
    buttonRef.current?.focus();
  };
  return (
    <>
      <UpdaterState updater={updater} />
      {isReady && target === undefined && <p className={styles.note}>目前沒有可以升級的新版本。</p>}
      {isReady && target !== undefined && !releases.checkEnabled && <p className={styles.note}>版本檢查關閉時不能一鍵升級。</p>}
      {isReady && target !== undefined && releases.checkEnabled && (
        <div>
          <Button
            ref={buttonRef}
            variant="primary"
            onClick={() => {
              setIsConfirming(true);
            }}
          >
            {`升級到 ${target.version}`}
          </Button>
        </div>
      )}
      {isConfirming && target !== undefined && <ConfirmUpgrade version={target.version} current={current.version} onClose={close} />}
    </>
  );
}

/** 升級：更新程式的狀態、「升級到 X」、等待中、執行中、重新啟動與升級完的提示。 */
export function UpgradeSection({ data, loadedVersion, isRestarting }: UpgradeSectionProps) {
  const { updater, current } = data;
  const run = updater.run;
  const isRunning = run?.state === 'running';
  return (
    <SettingsSection title="升級" description={<p>由主機上的更新程式執行：先備份，再下載、切換、遷移、啟動、確認。只能升到比目前新的發行版。</p>}>
      <div className={styles.stack}>
        {isRestarting && <Notice tone="info" role="status">Kumi 正在重新啟動…完成後這個頁面會自動接上，不用重新整理。</Notice>}
        {current.version !== loadedVersion && (
          <Notice tone="success" role="status" actions={<Button variant="primary" onClick={reloadPage}>重新整理頁面</Button>}>
            {`已升級到 ${current.version}，重新整理頁面以載入新版的網頁。`}
          </Notice>
        )}
        {updater.pending !== null && <PendingRequest pending={updater.pending} />}
        {isRunning && <RunProgress run={run} />}
        {updater.pending === null && !isRunning && <IdleActions data={data} />}
      </div>
    </SettingsSection>
  );
}
