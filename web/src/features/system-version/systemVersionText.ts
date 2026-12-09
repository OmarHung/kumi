import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import type { CheckError, InstallState, UpgradeRunState, UpgradeStep } from '../../api/systemVersion';
import { lazyLabels } from '../../i18n/lazyLabels';

export const NO_PERMISSION = msg`只有組織的擁有者可以看版本與升級。`;

/** 在主機上安裝更新程式的指令（docs/OPERATIONS.md）。 */
export const UPDATER_INSTALL_COMMAND = 'bash scripts/ops/updater.sh install';

/** 在主機上查看更新程式狀態、處理完後確認、手動升級的指令（不翻）。 */
const UPDATER_STATUS_COMMAND = 'bash scripts/ops/updater.sh status';
const UPDATER_ACKNOWLEDGE_COMMAND = 'bash scripts/ops/updater.sh acknowledge';
const UPDATER_UPGRADE_COMMAND = 'bash scripts/ops/updater.sh upgrade <version>';

export const CHECK_ERROR_TEXT = lazyLabels<CheckError>({
  unreachable: msg`上次檢查失敗：連不上 GitHub。確認伺服器連得到外網，稍後再按「立即檢查」。`,
  rate_limited: msg`上次檢查失敗：GitHub 暫時限制了查詢次數。等一陣子再按「立即檢查」。`,
  invalid_response: msg`上次檢查失敗：GitHub 回的資料格式不對。稍後再試；一直這樣請回報給維護的人。`,
});

export const INSTALL_STATE_TEXT = lazyLabels<Exclude<InstallState, 'ready'>>({
  not_git: msg`安裝目錄不是 git clone，更新程式不能替它換版本。`,
  dirty: msg`安裝目錄裡有未提交的修改，更新程式不會動它。`,
  not_release: msg`安裝目錄停在不是發行版的提交上（要停在 vX.Y.Z 標籤），更新程式不會動它。`,
  unknown: msg`更新程式還沒回報安裝目錄的狀態。`,
});

/** 升級的步驟，照執行的順序。rollback 只在退回時出現。 */
export const UPGRADE_STEPS: readonly UpgradeStep[] = ['preflight', 'backup', 'fetch', 'pull', 'switch', 'deploy', 'verify'];

export const STEP_TEXT = lazyLabels<UpgradeStep>({
  preflight: msg`檢查環境與版本`,
  backup: msg`備份資料（升級前的備份）`,
  fetch: msg`下載發行資訊`,
  pull: msg`拉新版的映像檔`,
  switch: msg`切換到新版的程式`,
  deploy: msg`遷移資料庫並啟動新版`,
  verify: msg`確認新版正常`,
  rollback: msg`退回上一版的程式`,
});

export const RUN_STATE_TEXT = lazyLabels<UpgradeRunState>({
  running: msg`執行中`,
  succeeded: msg`成功`,
  failed: msg`失敗`,
  rolled_back: msg`已退回`,
  rejected: msg`被拒絕`,
});

// 用 Map：代碼是更新程式送來的字串，物件查表會查到 constructor、__proto__ 這些原型上的東西。
// 代碼本身是網頁與更新程式之間的合約，不翻；只翻給人看的說明。
const RUN_ERROR_TEXT: ReadonlyMap<string, MessageDescriptor> = new Map<string, MessageDescriptor>([
  ['install_not_ready', msg`安裝目錄不是停在發行版標籤上的乾淨 git clone。`],
  ['busy', msg`另一個升級或部署正在進行。`],
  ['manifest_unavailable', msg`下載不到那個版本的發行說明檔（kumi-release.txt）。`],
  ['manifest_invalid', msg`發行說明檔的格式不對或缺欄位。`],
  ['version_mismatch', msg`發行說明檔的版本和要求的不同。`],
  ['not_newer', msg`要求的版本沒有比目前安裝的新。`],
  ['upgrade_path_unsupported', msg`目前的版本太舊，不能直接升到這一版：要先手動升到中間的版本。`],
  ['fetch_failed', msg`抓不到那個版本的 git 標籤。`],
  ['commit_mismatch', msg`標籤的提交和發行說明檔寫的不同，已經停止。`],
  ['backup_failed', msg`升級前的備份失敗，什麼都沒有動。`],
  ['pull_failed', msg`映像檔拉不下來。`],
  ['switch_failed', msg`切換 git 版本失敗（例如有未追蹤的檔案擋住），已切回原本的。`],
  ['deploy_failed', msg`新版部署失敗（資料庫遷移、啟動或就緒檢查沒過）。`],
  ['verify_failed', msg`新版起來了，但回報的版本不對。`],
  ['rollback_failed', msg`退回上一版的程式也失敗了，需要人到主機上處理。`],
  [
    'needs_attention',
    msg`上一次升級失敗、狀態不明，要先到主機處理：執行 ${UPDATER_STATUS_COMMAND} 查看，處理完執行 ${UPDATER_ACKNOWLEDGE_COMMAND}。處理完之前不能從網頁升級。`,
  ],
  [
    'cooldown',
    msg`這個版本剛剛升級失敗過，一小時內不能從網頁再試。要立刻重試，請在主機上執行 ${UPDATER_UPGRADE_COMMAND}。`,
  ],
  ['too_many_attempts', msg`24 小時內從網頁觸發的升級已經達到上限（3 次）。請明天再試，或在主機上手動升級。`],
  ['image_mismatch', msg`下載的映像檔和發行說明的提交對不上，沒有切換。請回報給維護者。`],
  ['interrupted', msg`升級進行到一半，更新程式被停掉了（例如主機重新開機），目前的狀態不明，需要人到主機上確認。`],
]);

/** 更新程式回報的錯誤代碼翻成給人看的說明；不認得的顯示「其他錯誤（代碼）」。 */
export function runErrorText(code: string): string {
  const descriptor = RUN_ERROR_TEXT.get(code);
  return descriptor === undefined ? t`其他錯誤（${code}）` : i18n._(descriptor);
}

export const STALLED_UPDATER_TEXT = msg`主機更新程式沒有回應：這次升級可能卡住了。到主機執行 ${UPDATER_STATUS_COMMAND} 查看。`;
export const VOIDED_REQUEST_TEXT = msg`主機沒有接手這次升級（逾時作廢）。確認主機的更新程式在跑，再重新送出。`;
export const WATCH_TIMEOUT_TEXT = msg`沒有收到結果，請到主機執行 ${UPDATER_STATUS_COMMAND} 查看。`;
