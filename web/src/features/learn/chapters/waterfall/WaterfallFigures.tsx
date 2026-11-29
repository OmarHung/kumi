import { Icon } from '../../../../components/Icon/Icon';
import { Marker } from '../../../help/HelpVisuals';
import styles from './WaterfallFigures.module.css';

/*
 * 階段式的示意圖：用 Kumi 的圖示與介面的形狀畫，不是截圖。示意框 aria-hidden，圖例（有序清單）才是內容。
 */

const PHASES = ['需求', '設計', '開發', '測試', '驗收', '結案'] as const;

/** 「一段做完才往下」：六階段排成往右下的階梯，每一階前面是上一階的關卡。 */
export function PhaseStairs() {
  return (
    <figure className={styles.figure} aria-label="階段式的示意圖：六個階段排成階梯，做完一段才走下一段">
      <div className={styles.stairs} aria-hidden="true">
        {PHASES.map((phase, index) => (
          <span key={phase} className={styles.stair} data-step={index}>
            <Icon name={index === PHASES.length - 1 ? 'stateDone' : 'stateInProgress'} />
            {phase}
          </span>
        ))}
      </div>
      <figcaption className={styles.caption}>每一階做完、確認過，才走下一階；退回上一階要有理由。</figcaption>
    </figure>
  );
}

/** 「里程碑」：規劃頁上一個里程碑的樣子——名稱、到期日、完成幾個。 */
export function MilestoneMock() {
  return (
    <figure className={styles.figure} aria-label="規劃頁的里程碑示意圖">
      <div className={styles.milestone} aria-hidden="true">
        <span className={styles.milestoneHead}>
          <Icon name="calendar" />
          <span className={styles.milestoneName}>設計定稿</span>
          <Marker n={1} />
        </span>
        <span className={styles.milestoneDue}>到期日 12/15</span>
        <span className={styles.track}>
          <span className={styles.fill} />
        </span>
        <span className={styles.milestoneCount}>
          完成 6／8
          <Marker n={2} />
        </span>
      </div>
      <figcaption>
        <ol className={styles.legend}>
          <li>
            <Marker n={1} />
            <span>里程碑：一個有到期日的目標，例如「設計定稿」</span>
          </li>
          <li>
            <Marker n={2} />
            <span>歸到這個里程碑的項目做完幾個，離目標差多少一眼就看得出來</span>
          </li>
        </ol>
      </figcaption>
    </figure>
  );
}
