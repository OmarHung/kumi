import { i18n } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import { lazyLabels } from '../../i18n/lazyLabels';
import type { SessionUser } from '../../api/types';
import type { PageVariant } from '../../components/PageLayout/PageLayout';

/** 設定中心的兩組：自己的（每個人都有）與組織的（擁有者與管理員）。 */
export type SettingsHubGroup = 'personal' | 'organization';

export type SettingsHubPageKey =
  | 'account'
  | 'notifications'
  | 'ai-accounts'
  | 'integrations'
  | 'organization'
  | 'description-templates'
  | 'email-settings'
  | 'storage-usage'
  | 'ai-settings'
  | 'host-agents'
  | 'system-version';

export type SettingsHubAccess = 'everyone' | 'admin' | 'owner';

export interface SettingsHubPage {
  readonly key: SettingsHubPageKey;
  readonly path: string;
  /** 次導覽的名稱，也是頁列的 h1 與瀏覽器分頁的標題。 */
  readonly label: string;
  readonly group: SettingsHubGroup;
  /** 誰在次導覽看得到這一項。只是隱藏入口：不夠格的人打了網址，頁面自己說沒有權限，真正的檢查在後端。 */
  readonly access: SettingsHubAccess;
  /** 閱讀頁（表單、說明）或清單頁（表格用滿寬度），docs/DESIGN.md 6.2。 */
  readonly variant: Extract<PageVariant, 'reading' | 'list'>;
}

const ORGANIZATION_PAGE_LABEL = msg({ message: '組織', comment: '設定中心的頁名：組織的基本設定' });

export const SETTINGS_HUB_GROUP_LABELS = lazyLabels<SettingsHubGroup>({
  personal: msg({ message: '個人', comment: '設定中心的分組：自己的設定' }),
  organization: msg({ message: '組織', comment: '設定中心的分組：組織的設定' }),
});

/**
 * 設定中心的每一頁（docs/design/08-interaction.md 8.3「設定中心」）：照這個順序排在次導覽。
 * 網址沿用改版前的（/account、/ai-settings…），舊的書籤、信裡與文件裡的連結照樣能用。
 */
export const SETTINGS_HUB_PAGES: readonly SettingsHubPage[] = [
  { key: 'account', path: '/account', get label() { return t`我的帳號`; }, group: 'personal', access: 'everyone', variant: 'reading' },
  { key: 'notifications', path: '/account/notifications', get label() { return t`通知`; }, group: 'personal', access: 'everyone', variant: 'reading' },
  { key: 'ai-accounts', path: '/account/ai', get label() { return t`我的 AI 助理`; }, group: 'personal', access: 'everyone', variant: 'reading' },
  { key: 'integrations', path: '/account/integrations', get label() { return t`命令列與整合`; }, group: 'personal', access: 'everyone', variant: 'reading' },
  // 名稱用 getter：每次讀都依當下的語言翻（語系一換整棵樹重新掛載，不必每個元件自己訂閱）。
  { key: 'organization', path: '/organization', get label() { return i18n._(ORGANIZATION_PAGE_LABEL); }, group: 'organization', access: 'admin', variant: 'reading' },
  { key: 'description-templates', path: '/description-templates', get label() { return t`說明格式`; }, group: 'organization', access: 'admin', variant: 'list' },
  { key: 'email-settings', path: '/email-settings', get label() { return t`寄信設定`; }, group: 'organization', access: 'admin', variant: 'reading' },
  { key: 'storage-usage', path: '/storage-usage', get label() { return t`儲存空間`; }, group: 'organization', access: 'admin', variant: 'reading' },
  { key: 'ai-settings', path: '/ai-settings', get label() { return t`AI 助理設定`; }, group: 'organization', access: 'admin', variant: 'reading' },
  { key: 'host-agents', path: '/ai-settings/host', get label() { return t`AI 助理主機代理`; }, group: 'organization', access: 'owner', variant: 'reading' },
  { key: 'system-version', path: '/system', get label() { return t`版本與升級`; }, group: 'organization', access: 'owner', variant: 'reading' },
];

/** 說明格式的新增與編輯頁不在設定中心的版面裡（填滿畫面的編輯器），但側欄的「設定」照樣是目前所在。 */
const DESCRIPTION_TEMPLATE_EDIT_PREFIX = '/description-templates/';

export function canSeeSettingsHubPage(page: SettingsHubPage, user: SessionUser): boolean {
  if (page.access === 'everyone') return true;
  // 主機 AI 代理與版本升級只有組織擁有者管（管理員看不到入口；後端也一律 403）。
  if (page.access === 'owner') return user.role === 'owner';
  return user.role === 'owner' || user.role === 'admin';
}

export function visibleSettingsHubPages(user: SessionUser): readonly SettingsHubPage[] {
  return SETTINGS_HUB_PAGES.filter((page) => canSeeSettingsHubPage(page, user));
}

/** 比對用的路徑：去掉結尾的斜線、轉小寫（React Router 的路由不分大小寫，/Account/AI 也會掛上「我的 AI 助理」）。 */
function normalizedPath(pathname: string): string {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  return path.toLowerCase();
}

/** 網址對到哪一頁（完全相同才算）；對不到是 undefined。 */
export function findSettingsHubPage(pathname: string): SettingsHubPage | undefined {
  const path = normalizedPath(pathname);
  return SETTINGS_HUB_PAGES.find((page) => page.path === path);
}

export function settingsHubPage(key: SettingsHubPageKey): SettingsHubPage {
  const page = SETTINGS_HUB_PAGES.find((candidate) => candidate.key === key);
  if (page === undefined) throw new Error(`沒有這一頁設定：${key}`); // i18n-ignore：開發者看的程式錯誤，不會出現在畫面上
  return page;
}

/** 側欄的「設定」是不是目前所在：設定中心的每一頁，加上說明格式的新增與編輯頁。 */
export function isSettingsHubPath(pathname: string): boolean {
  return findSettingsHubPage(pathname) !== undefined || normalizedPath(pathname).startsWith(DESCRIPTION_TEMPLATE_EDIT_PREFIX);
}
