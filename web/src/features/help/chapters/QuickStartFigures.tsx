import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon, type IconName } from '../../../components/Icon/Icon';
import { PRODUCT_NAME } from '../../../config/product';
import { Marker, UiButton } from '../HelpVisuals';
import styles from './QuickStartFigures.module.css';

/*
 * 快速上手的示意圖：用真的圖示與介面的形狀畫出「在畫面的哪裡」，不是截圖（截圖會帶到真的資料，畫面一改就過時）。
 * 示意框本身 aria-hidden，圖例（有序清單）才是內容，編號對得上。
 */

interface MockNavItem {
  readonly icon: IconName;
  readonly label: string;
  readonly marker?: number;
}

function mockNav(): readonly MockNavItem[] {
  return [
    { icon: 'myWork', label: t`我的工作`, marker: 2 },
    { icon: 'overview', label: t`專案總覽` },
    { icon: 'notifications', label: t`收件匣`, marker: 3 },
    { icon: 'knowledge', label: t`知識庫` },
    { icon: 'sites', label: t`網站` },
    { icon: 'projects', label: t`專案`, marker: 4 },
    { icon: 'settings', label: t({ message: '設定', comment: '側欄的「設定」' }) },
  ];
}

function MockSidebar() {
  return (
    <div className={styles.mockSidebar}>
      <span className={styles.mockBrand}>{PRODUCT_NAME}</span>
      <span className={styles.mockSearch}>
        <Icon name="search" />
        <span className={styles.mockLabel}>{t`搜尋`}</span>
        <Marker n={1} />
      </span>
      {mockNav().map((item) => (
        <span key={item.label} className={styles.mockNavItem}>
          <Icon name={item.icon} />
          <span className={styles.mockLabel}>{item.label}</span>
          {item.marker !== undefined && <Marker n={item.marker} />}
        </span>
      ))}
    </div>
  );
}

function MockMain() {
  return (
    <div className={styles.mockMain}>
      <span className={styles.mockBar}>
        <span className={styles.mockLine} data-width="short" />
      </span>
      <span className={styles.mockContent}>
        <span className={styles.mockLine} />
        <span className={styles.mockLine} data-width="long" />
        <span className={styles.mockLine} />
        <span className={styles.mockLine} data-width="short" />
      </span>
      <span className={styles.mockAssistant}>
        <Marker n={5} />
        <span className={styles.mockFab}>
          <Icon name="sparkles" />
        </span>
      </span>
    </div>
  );
}

interface LegendItem {
  readonly n: number;
  readonly title: ReactNode;
  readonly text: ReactNode;
}

function legendItems(): readonly LegendItem[] {
  return [
    {
      n: 1,
      title: t`搜尋或跳到…`,
      text: (
        <Trans>
          打編號或標題直接過去，<kbd>⌘K</kbd>／<kbd>Ctrl+K</kbd>
        </Trans>
      ),
    },
    { n: 2, title: <Link to="/my-work">{t`我的工作`}</Link>, text: t`所有專案裡你負責的` },
    { n: 3, title: <Link to="/inbox">{t`收件匣`}</Link>, text: t`指派、提及、回覆` },
    { n: 4, title: <Link to="/projects">{t`專案`}</Link>, text: t`點一個進去` },
    { n: 5, title: t`AI 助理`, text: t`幫你建任務、查進度` },
  ];
}

/** 「認識畫面」：側欄、內容、右下角的 AI 助理，加編號的圖例。 */
export function ScreenMap() {
  return (
    <figure className={styles.figure} aria-label={t`畫面的示意圖`}>
      <div className={styles.frame} aria-hidden="true">
        <MockSidebar />
        <MockMain />
      </div>
      <figcaption>
        <ol className={styles.legend}>
          {legendItems().map((item) => (
            <li key={item.n}>
              <Marker n={item.n} />
              <span>
                <strong>{item.title}</strong>
                <span className={styles.legendText}>{item.text}</span>
              </span>
            </li>
          ))}
        </ol>
      </figcaption>
    </figure>
  );
}

function projectActions(): readonly { readonly icon: IconName; readonly label: string }[] {
  return [
    { icon: 'sparkles', label: t`AI 助理` },
    { icon: 'info', label: t`資訊` },
    { icon: 'knowledge', label: t`知識庫` },
    { icon: 'settings', label: t({ message: '設定', comment: '專案頁上方的「設定」按鈕' }) },
    { icon: 'calendar', label: t`規劃` },
    { icon: 'members', label: t`成員` },
  ];
}

/** 「進入專案」：專案頁的頁列與版面分頁長什麼樣子。 */
export function ProjectBarMock() {
  return (
    <figure className={styles.figure} aria-label={t`專案頁上方的示意圖`}>
      <div className={styles.projectFrame} aria-hidden="true">
        <span className={styles.projectTitle}>
          <span className={styles.projectKey}>WEB</span>{t`官網改版`}
        </span>
        <span className={styles.projectActions}>
          {projectActions().map((action) => (
            <span key={action.label} className={styles.projectAction}>
              <Icon name={action.icon} />
              {action.label}
            </span>
          ))}
          <Icon name="more" />
        </span>
        <span className={styles.projectTabs}>
          <span className={styles.projectTab} data-current="true">
            <Icon name="table" />
            {t`表格`}
          </span>
          <span className={styles.projectTab}>
            <Icon name="board" />
            {t`看板`}
          </span>
          <span className={styles.projectTab}>
            <Icon name="calendar" />
            {t`行事曆`}
          </span>
          <span className={styles.projectTab}>
            <Icon name="timeline" />
            {t`時間軸`}
          </span>
        </span>
      </div>
    </figure>
  );
}

/** 「AI 助理」：建議卡的樣子——列出要改什麼，按「套用」才會改。 */
export function ProposalMock() {
  return (
    <figure className={styles.figure} aria-label={t`AI 助理的建議卡示意圖：列出要改什麼，下面是「套用」與「不要」`}>
      <div className={styles.proposal} aria-hidden="true">
        <span className={styles.proposalHead}>
          <Icon name="sparkles" />
          {t`修改建議`} · <span className={styles.projectKey}>WEB-12</span> {t`首頁改版`}
        </span>
        <span className={styles.proposalRow}>
          <span className={styles.proposalField}>{t({ message: '狀態', comment: '建議卡上的欄位名稱' })}</span>
          <span className={styles.proposalOld}>{t`待處理`}</span>
          <Icon name="chevronRight" />
          <span>{t`進行中`}</span>
        </span>
        <span className={styles.proposalRow}>
          <span className={styles.proposalField}>{t`留言`}</span>
          <span>{t`我明天開始做`}</span>
        </span>
        <span className={styles.proposalActions}>
          <UiButton tone="primary">{t`套用`}</UiButton>
          <UiButton>{t`不要`}</UiButton>
        </span>
      </div>
    </figure>
  );
}
