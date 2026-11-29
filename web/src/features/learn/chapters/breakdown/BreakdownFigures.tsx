import { Icon, type IconName } from '../../../../components/Icon/Icon';
import { Marker } from '../../../help/HelpVisuals';
import styles from './BreakdownFigures.module.css';

/*
 * 拆工作的示意圖：用 Kumi 的圖示與介面的形狀畫，不是截圖。框本身 aria-hidden，意思寫在旁邊的圖例與文字。
 */

interface TreeRow {
  readonly level: 0 | 1 | 2;
  readonly icon: IconName;
  readonly kind: string;
  readonly title: string;
}

const TREE: readonly TreeRow[] = [
  { level: 0, icon: 'stateBacklog', kind: '史詩', title: '範例：會員系統' },
  { level: 1, icon: 'stateNotStarted', kind: '故事', title: '範例：會員登入' },
  { level: 2, icon: 'stateInProgress', kind: '任務', title: '做登入表單' },
  { level: 2, icon: 'stateInProgress', kind: '任務', title: '串接驗證服務' },
  { level: 1, icon: 'stateNotStarted', kind: '故事', title: '範例：忘記密碼' },
  { level: 2, icon: 'stateInProgress', kind: '任務', title: '寄出重設信' },
];

/** 由大到小：史詩、故事、任務三層，每往下一層縮排一格。 */
export function LevelsFigure() {
  return (
    <figure className={styles.figure} aria-label="由大到小拆工作的示意圖：史詩底下有故事，故事底下有任務">
      <div className={styles.tree} aria-hidden="true">
        {TREE.map((row, index) => (
          <span key={`${row.title}-${String(index)}`} className={styles.treeRow} data-level={row.level}>
            <Icon name={row.icon} />
            <span className={styles.kind}>{row.kind}</span>
            <span>{row.title}</span>
          </span>
        ))}
      </div>
      <figcaption>
        <ol className={styles.legend}>
          <li>
            <Marker n={1} />
            <span>史詩（Epic）：一個大目標，要好幾個週期才做得完</span>
          </li>
          <li>
            <Marker n={2} />
            <span>故事（User Story）：使用者得到的一件好處，一個週期內做得完</span>
          </li>
          <li>
            <Marker n={3} />
            <span>任務（Task）：一個人幾天內做得完的一小塊工作</span>
          </li>
        </ol>
      </figcaption>
    </figure>
  );
}

/** 使用者故事的三句話加驗收條件。 */
export function StoryFigure() {
  return (
    <figure className={styles.figure} aria-label="使用者故事的寫法示意圖：身為誰，想要什麼，以便得到什麼，加上驗收條件">
      {/* 卡片上的字就是範例本身，報讀軟體照樣讀得到（只有勾勾是裝飾）。 */}
      <div className={styles.card}>
        <span className={styles.cardTitle}>範例：會員登入</span>
        <span className={styles.cardLine}>
          <span className={styles.cardLabel}>身為</span>會員
        </span>
        <span className={styles.cardLine}>
          <span className={styles.cardLabel}>我想要</span>用 Email 與密碼登入
        </span>
        <span className={styles.cardLine}>
          <span className={styles.cardLabel}>以便</span>看到自己的訂單
        </span>
        <span className={styles.cardDivider} />
        <span className={styles.cardLine}>
          <Icon name="check" />
          密碼錯誤時顯示說明，不洩漏帳號是否存在
        </span>
        <span className={styles.cardLine}>
          <Icon name="check" />
          連續失敗五次後暫停登入十分鐘
        </span>
      </div>
    </figure>
  );
}

// 長條的長度寫在 BreakdownFigures.module.css 的 .sizeBar[data-points]：改這裡的數字要一起改。
const SIZES: readonly number[] = [1, 2, 3, 5, 8];

/** 相對大小：一排點數越來越大的長條，大小是「比誰大幾倍」，不是幾小時。 */
export function SizeFigure() {
  return (
    <figure className={styles.figure} aria-label="故事點數的示意圖：1、2、3、5、8 點，長條越長代表越大">
      <div className={styles.sizes} aria-hidden="true">
        {SIZES.map((points) => (
          <span key={points} className={styles.sizeRow}>
            <span className={styles.sizePoints}>{points}</span>
            <span className={styles.sizeBar} data-points={points} />
          </span>
        ))}
      </div>
      <figcaption className={styles.caption}>1、2、3、5、8：越往後差距越大，比的是「比那一件大幾倍」，不是幾小時。</figcaption>
    </figure>
  );
}
