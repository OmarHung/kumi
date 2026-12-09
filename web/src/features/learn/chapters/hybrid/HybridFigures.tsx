import { Icon } from '../../../../components/Icon/Icon';
import { Marker } from '../../../help/HelpVisuals';
import styles from './HybridFigures.module.css';
import { Trans, useLingui } from '@lingui/react/macro';
import { msg } from '@lingui/core/macro';
import type { MessageDescriptor } from '@lingui/core';

/*
 * 混合式的示意圖：用 Kumi 的圖示與介面的形狀畫，不是截圖。示意框 aria-hidden，圖例或旁邊的文字才是內容。
 */

interface OuterPhase {
  readonly name: MessageDescriptor;
  /** 這一段結束有里程碑（日曆圖示）。 */
  readonly hasMilestone: boolean;
  /** 內層的看板放在這一段裡（框加深）。 */
  readonly holdsBoard: boolean;
}

const OUTER: readonly OuterPhase[] = [
  { name: msg`需求確認`, hasMilestone: false, holdsBoard: false },
  { name: msg`設計`, hasMilestone: true, holdsBoard: false },
  { name: msg`開發`, hasMilestone: false, holdsBoard: true },
  { name: msg`客戶驗收`, hasMilestone: true, holdsBoard: false },
];
const COLUMNS: readonly { readonly name: MessageDescriptor; readonly cards: number }[] = [
  { name: msg`待辦`, cards: 2 },
  { name: msg`進行中`, cards: 2 },
  { name: msg`內部驗收`, cards: 1 },
  { name: msg`等客戶`, cards: 1 },
  { name: msg`完成`, cards: 2 },
];

/** 「兩層」：上面一條階段加里程碑管承諾，下面一排看板欄管每天的任務。 */
export function LayersFigure() {
  const { t, i18n } = useLingui();
  return (
    <figure className={styles.figure} aria-label={t`混合式的示意圖：上面是階段與里程碑，下面是看板`}>
      <div className={styles.frame} aria-hidden="true">
        <span className={styles.outer}>
          {OUTER.map((phase) => (
            <span key={phase.name.id} className={styles.phase} data-inner={phase.holdsBoard ? 'true' : undefined}>
              {i18n._(phase.name)}
              {phase.hasMilestone && <Icon name="calendar" />}
            </span>
          ))}
          <Marker n={1} />
        </span>
        <span className={styles.board}>
          {COLUMNS.map((column) => (
            <span key={column.name.id} className={styles.column}>
              <span className={styles.columnName}>{i18n._(column.name)}</span>
              {Array.from({ length: column.cards }, (_, index) => (
                <span key={index} className={styles.card} />
              ))}
            </span>
          ))}
          <Marker n={2} />
        </span>
      </div>
      <figcaption>
        <ol className={styles.legend}>
          <li>
            <Marker n={1} />
            <span><Trans>外層：階段與里程碑（Milestone，日曆圖示），管對客戶的承諾與驗收（Acceptance）</Trans></span>
          </li>
          <li>
            <Marker n={2} />
            <span><Trans>內層：開發這一段裡，任務在看板上一欄一欄往右走</Trans></span>
          </li>
        </ol>
      </figcaption>
    </figure>
  );
}

/** 「等客戶」：卡片不停在進行中，改放到「等客戶」那一欄，誰在等誰一眼看得出來。 */
export function WaitingMock() {
  const { t } = useLingui();
  return (
    <figure className={styles.figure} aria-label={t`看板示意圖：等客戶的卡片放在自己的一欄`}>
      <div className={styles.waiting} aria-hidden="true">
        <span className={styles.column}>
          <span className={styles.columnName}><Trans>進行中</Trans></span>
          <span className={styles.card} />
        </span>
        <span className={styles.column} data-waiting="true">
          <span className={styles.columnName}><Trans>等客戶</Trans></span>
          <span className={styles.card}>
            <Icon name="lock" />
          </span>
          <span className={styles.card} />
        </span>
      </div>
      <figcaption className={styles.caption}><Trans>「等客戶」自己一欄，鎖頭表示卡在別人那裡：哪幾件在等客戶一眼看得出來，不和還在做的混在一起。</Trans></figcaption>
    </figure>
  );
}
