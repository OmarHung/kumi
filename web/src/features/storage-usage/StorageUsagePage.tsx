import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { useQuery } from '@tanstack/react-query';
import { isApiError } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import { fetchStorageUsage, type StorageAreaUsage, type StorageUsage } from '../../api/storage';
import { isOrganizationAdmin, useCurrentUser } from '../../auth/CurrentUser';
import { Notice } from '../../components/Notice/Notice';
import { SettingsSection } from '../../components/SettingsSection/SettingsSection';
import { Skeleton } from '../../components/Skeleton/Skeleton';
import { NoPermission } from '../../components/StatusViews/NoPermission';
import { ErrorState, RefetchErrorNotice } from '../../components/StatusViews/StatusViews';
import { formatBytes, formatLimit } from './formatBytes';
import { formatNumber } from '../../i18n/format';
import styles from './StorageUsage.module.css';

const SKELETON_ROWS = 4;
const HTTP_FORBIDDEN = 403;

function noPermissionMessage(): string {
  return t`只有組織的擁有者與管理員可以看儲存空間的用量。`;
}

/** 儲存區域代碼（伺服器的）對成畫面上的名稱；不認得的照原字串。 */
function areaTitle(area: string): string {
  switch (area) {
    case 'item_attachments':
      return t`項目的附件`;
    case 'knowledge_attachments':
      return t`知識庫的附件`;
    case 'assistant_attachments':
      return t`AI 助理的附件`;
    default:
      return area;
  }
}

function OrganizationSection({ usage }: { readonly usage: StorageUsage }) {
  const { t } = useLingui();
  const limit = usage.organizationLimitBytes;
  // 等於上限時伺服器就擋新的上傳，所以「達到」也要警告。
  const isFull = limit !== null && usage.totalBytes >= limit;
  const isOver = limit !== null && usage.totalBytes > limit;
  const used = formatBytes(usage.totalBytes);
  const limitText = limit === null ? '' : formatLimit(limit);
  const excess = limit === null ? '' : formatBytes(usage.totalBytes - limit);
  return (
    <SettingsSection title={t`組織的附件`} description={t`項目、知識庫與 AI 助理的附件加起來，刪除的項目與垃圾桶裡的頁面也照算。`} isContentStart>
      <div className={styles.stack}>
        <p className={styles.figure}>
          {limit === null ? t`已用 ${used}，不限制` : t`已用 ${used}／${limitText}`}
        </p>
        {limit !== null && (
          <progress
            className={isFull ? `${styles.track} ${styles.trackOver}` : styles.track}
            aria-label={t`組織的附件用量`}
            aria-valuetext={t`已用 ${used}，上限 ${limitText}`}
            max={limit}
            value={Math.min(usage.totalBytes, limit)}
          />
        )}
        {isFull && (
          <Notice tone="warning" role="none">
            {isOver
              ? t`已經超過上限 ${excess}：新的上傳會被擋下，下載與刪除照常。請刪掉不用的附件，或調高上限。`
              : t`已經達到上限：新的上傳會被擋下，下載與刪除照常。請刪掉不用的附件，或調高上限。`}
          </Notice>
        )}
      </div>
    </SettingsSection>
  );
}

function AreaSection({ area }: { readonly area: StorageAreaUsage }) {
  const { t } = useLingui();
  const files = formatNumber(area.files);
  return (
    <SettingsSection title={areaTitle(area.area)}>
      <p className={styles.figure}>
        {formatBytes(area.bytes)}
        <span className={styles.note}>{t`・${files} 個檔案`}</span>
      </p>
    </SettingsSection>
  );
}

function DailySection({ usage }: { readonly usage: StorageUsage }) {
  const { t } = useLingui();
  const limit = usage.personDailyLimitBytes;
  return (
    <SettingsSection title={t`每人每日的上傳量`} description={t`每個人過去 24 小時最多能上傳的量；歷史匯入只算組織的總量。`}>
      <div className={styles.stack}>
        <p className={styles.figure}>{limit === null ? t`不限制` : formatLimit(limit)}</p>
        <p className={styles.note}>{t`上限在部署的設定（Attachments:Quota:*）調整。`}</p>
      </div>
    </SettingsSection>
  );
}

function UsageContent() {
  const { t } = useLingui();
  const usage = useQuery({ queryKey: queryKeys.storageUsage, queryFn: ({ signal }) => fetchStorageUsage(signal) });
  if (usage.isPending) return <Skeleton label={t`正在載入儲存空間的用量…`} rows={SKELETON_ROWS} />;
  if (usage.isLoadingError && isApiError(usage.error) && usage.error.status === HTTP_FORBIDDEN) {
    return <NoPermission message={noPermissionMessage()} />;
  }
  if (usage.isLoadingError) {
    return (
      <ErrorState
        error={usage.error}
        title={t`用量載入失敗`}
        onRetry={() => {
          void usage.refetch();
        }}
      />
    );
  }
  return (
    <>
      <RefetchErrorNotice query={usage} message={t`無法更新用量，畫面上可能是舊的。`} />
      <OrganizationSection usage={usage.data} />
      {usage.data.areas.map((area) => (
        <AreaSection key={area.area} area={area} />
      ))}
      <DailySection usage={usage.data} />
    </>
  );
}

/**
 * 儲存空間（設定中心，只有組織管理員）：附件用了多少、上限多少。只讀：上限在部署的設定，網頁不能改。
 * 不是管理員打了網址：說沒有權限，也不去讀用量（真正的檢查在後端）。
 */
export function StorageUsagePage() {
  const user = useCurrentUser();
  if (!isOrganizationAdmin(user)) return <NoPermission message={noPermissionMessage()} />;
  return <UsageContent />;
}
