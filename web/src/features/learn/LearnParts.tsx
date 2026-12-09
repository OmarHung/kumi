import { useId, type ReactNode } from 'react';
import { Icon, type IconName } from '../../components/Icon/Icon';
import { BRAND_MARK_SRC } from '../../config/product';
import { HelpSection } from '../help/HelpParts';
import styles from './Learn.module.css';
import { i18n, type MessageDescriptor } from '@lingui/core';
import { msg, t } from '@lingui/core/macro';
import { lazyLabels } from '../../i18n/lazyLabels';

/*
 * 學習中心的版面零件（docs/DESIGN.md 6.2「學習中心」）。使用說明的零件（HelpSection、StepFlow、IconList、Tiles、FaqItem）照用，
 * 這裡只放學習中心多出來的：由淺入深的分段、「在 Kumi 裡」的應用提示、延伸閱讀（外部連結）與比較表。
 */

/** 一節在這一章的哪一段：先講觀念（入門），再講細節（進階），中間穿插在 Kumi 裡怎麼做。 */
export type LearnLevel = 'basic' | 'advanced' | 'kumi';

const LEVEL_LABELS = lazyLabels<LearnLevel>({ basic: msg`入門`, advanced: msg`進階`, kumi: msg`在 Kumi 裡` });

interface LearnSectionProps {
  /** 網址的錨點（`/learn/scrum#events`）。 */
  readonly id: string;
  readonly title: string;
  /** 沒有就不標（延伸閱讀、常見問題這類不分深淺的節）。 */
  readonly level?: LearnLevel;
  /** 一章的第一節標 data-content-start（給 scripts/ui-audit.js 量高度預算）。 */
  readonly isContentStart?: boolean;
  readonly children: ReactNode;
}

/** 學習中心的一節：和使用說明的一節一樣，標題上方多一行小字標出是入門、進階還是在 Kumi 裡。 */
export function LearnSection({ id, title, level, isContentStart = false, children }: LearnSectionProps) {
  return (
    <HelpSection id={id} title={title} kicker={level === undefined ? undefined : LEVEL_LABELS[level]} isContentStart={isContentStart}>
      {children}
    </HelpSection>
  );
}

/**
 * 觀念講到一半時「這件事在 Kumi 裡怎麼做」：凹下去的一塊，開頭是 Kumi 的標誌加「在 Kumi 裡」。
 * 標誌是裝飾（名稱寫在旁邊）；不畫左邊的色條（第 1 節）。
 */
export function KumiTip({ children }: { readonly children: ReactNode }) {
  const labelId = useId();
  return (
    <div role="note" aria-labelledby={labelId} className={styles.tip}>
      <p id={labelId} className={styles.tipLabel}>
        <img className={styles.tipMark} src={BRAND_MARK_SRC} alt="" aria-hidden="true" />
        {t`在 Kumi 裡`}
      </p>
      <div className={styles.tipBody}>{children}</div>
    </div>
  );
}

export type ReferenceKind = 'article' | 'guide' | 'pdf' | 'video';

const KINDS: Readonly<Record<ReferenceKind, { readonly label: MessageDescriptor; readonly icon: IconName }>> = {
  article: { label: msg`文章`, icon: 'fileDocument' },
  guide: { label: msg`官方指南`, icon: 'knowledge' },
  pdf: { label: msg`PDF`, icon: 'filePdf' },
  video: { label: msg`影片`, icon: 'video' },
};

/** 外部資源的說明句：我們自己寫的用 msg 定義（讀的時候才翻），已經是字串的照原樣顯示。 */
export type Translatable = string | MessageDescriptor;

function translate(value: Translatable): string {
  return typeof value === 'string' ? value : i18n._(value);
}

export interface Reference {
  readonly key: string;
  readonly title: string;
  /** 一律 https。 */
  readonly url: string;
  readonly kind: ReferenceKind;
  /** 誰寫的、哪個網站或頻道（Scrum.org、Atlassian）。 */
  readonly source: string;
  /** 繁體中文、英文…… */
  readonly language: Translatable;
  /** 影片的長度，例如「約 15 分鐘」。 */
  readonly length?: Translatable;
  /** 自己的話寫的一句：看了會知道什麼。 */
  readonly description: Translatable;
}

function ReferenceItem({ item }: { readonly item: Reference }) {
  const kind = KINDS[item.kind];
  const meta = [i18n._(kind.label), item.source, translate(item.language), item.length === undefined ? undefined : translate(item.length)]
    .filter((part) => part !== undefined)
    .join(' · ');
  return (
    <li className={styles.reference}>
      <span className={styles.referenceIcon}>
        <Icon name={kind.icon} />
      </span>
      <span className={styles.referenceText}>
        <a className={styles.referenceLink} href={item.url} target="_blank" rel="noopener noreferrer">
          {item.title}
          <Icon name="externalLink" className={styles.referenceExternal} />
          <span className="visually-hidden">{t`（另開新分頁）`}</span>
        </a>
        <span className={styles.referenceMeta}>{meta}</span>
        <span className={styles.referenceDescription}>{translate(item.description)}</span>
      </span>
    </li>
  );
}

/** 延伸閱讀：外部的文章、官方指南與影片。另開新分頁（看完回來還在這一章），類型、來源、語言寫在連結下面。 */
export function References({ items }: { readonly items: readonly Reference[] }) {
  return (
    <ul className={styles.references} aria-label={t`延伸閱讀`}>
      {items.map((item) => (
        <ReferenceItem key={item.key} item={item} />
      ))}
    </ul>
  );
}

export interface CompareRow {
  readonly key: string;
  /** 第一格是這一列的名稱（列的表頭），其餘照欄的順序。 */
  readonly cells: readonly ReactNode[];
}

interface CompareTableProps {
  /** 表格的名稱，畫在表格上方。 */
  readonly caption: string;
  /** 欄的表頭；第一個是列名那一欄的表頭。 */
  readonly columns: readonly string[];
  readonly rows: readonly CompareRow[];
}

/**
 * 比較表：幾種做法並排比。窄的時候表格本身橫向捲動（整頁不橫向溢出），
 * 捲動的框可以用鍵盤聚焦再用方向鍵捲（tabIndex=0 加名稱）。
 */
export function CompareTable({ caption, columns, rows }: CompareTableProps) {
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table} data-columns={columns.length}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) =>
                index === 0 ? (
                  <th key={columns[index] ?? index} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={columns[index] ?? index}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
