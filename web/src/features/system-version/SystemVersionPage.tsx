import { useLingui } from '@lingui/react/macro';
import { i18n } from '@lingui/core';
import { useState } from 'react';
import type { UpgradeWatch } from '../../api/upgradeWatch';
import { isApiError } from '../../api/http';
import { isRestartingError, useSystemVersion, type SystemVersion } from '../../api/systemVersion';
import { useCurrentUser } from '../../auth/CurrentUser';
import { Notice } from '../../components/Notice/Notice';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { Skeleton } from '../../components/Skeleton/Skeleton';
import { NoPermission } from '../../components/StatusViews/NoPermission';
import { ErrorState } from '../../components/StatusViews/StatusViews';
import { useNow } from '../../lib/useNow';
import { CurrentVersionSection } from './CurrentVersionSection';
import { ReleasesSection } from './ReleasesSection';
import { RunResult } from './UpgradeRunViews';
import { UpgradeSection } from './UpgradeSection';
import { NO_PERMISSION } from './systemVersionText';

const SKELETON_ROWS = 3;
const HTTP_FORBIDDEN = 403;

interface ContentProps {
  readonly data: SystemVersion;
  readonly isRestarting: boolean;
  readonly watch: UpgradeWatch;
  readonly onCancelled: () => void;
}

function VersionContent({ data, isRestarting, watch, onCancelled }: ContentProps) {
  const { t } = useLingui();
  const now = useNow();
  // 頁面載入時的版本：升級完、api 換成新版之後它和 data.current.version 不同。
  const [loadedVersion] = useState(data.current.version);
  const lastRun = data.updater.run;
  return (
    <>
      <CurrentVersionSection current={data.current} />
      <ReleasesSection releases={data.releases} current={data.current.version} now={now} />
      <UpgradeSection data={data} loadedVersion={loadedVersion} isRestarting={isRestarting} watch={watch} onCancelled={onCancelled} />
      {lastRun !== null && lastRun.state !== 'running' && (
        <SettingsSection title={t`上一次升級`} description={<p>{t`主機更新程式記下的最後一次升級。`}</p>}>
          <RunResult run={lastRun} />
        </SettingsSection>
      )}
    </>
  );
}

function VersionBody() {
  const { t } = useLingui();
  const { query, watch, clearWatch } = useSystemVersion();
  const isRestarting = isRestartingError(query.error);
  if (query.data !== undefined) return <VersionContent data={query.data} isRestarting={isRestarting} watch={watch} onCancelled={clearWatch} />;
  if (isRestarting) {
    return (
      <Notice tone="info" role="status">
        {t`Kumi 正在重新啟動…完成後這個頁面會自動接上，不用重新整理。`}
      </Notice>
    );
  }
  if (query.isPending) return <Skeleton label={t`正在載入版本資訊…`} rows={SKELETON_ROWS} />;
  if (isApiError(query.error) && query.error.status === HTTP_FORBIDDEN) return <NoPermission message={i18n._(NO_PERMISSION)} />;
  return (
    <ErrorState
      error={query.error}
      title={t`版本資訊載入失敗`}
      onRetry={() => {
        void query.refetch();
      }}
    />
  );
}

/**
 * 設定中心的「版本與升級」（internal/HANDOFF-server-upgrade.md）：只有組織擁有者。
 * 不是擁有者打了網址：說沒有權限、不去讀（真正的檢查在後端，一律 403）。
 * 升級期間 api 會重新啟動：請求失敗（連不上、502、503）不是錯誤也不是登出，繼續輪詢到回來為止。
 */
export function SystemVersionPage() {
  const user = useCurrentUser();
  return user.role === 'owner' ? <VersionBody /> : <NoPermission message={i18n._(NO_PERMISSION)} />;
}
