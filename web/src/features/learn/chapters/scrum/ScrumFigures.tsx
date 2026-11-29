import { Icon, type IconName } from '../../../../components/Icon/Icon';
import styles from './ScrumFigures.module.css';

/*
 * Scrum 章的示意圖：衝刺的節奏、兩份待辦清單、最近幾個衝刺做完多少點。
 * 都是灰色的形狀加文字，不是真的畫面（也不是真的資料）；整個框 aria-hidden，意思寫在圖例與旁邊的文字。
 */

type DayEvent = 'plan' | 'review' | 'retro' | undefined;

/** 會議的圖示和第 3 節「一個衝刺的節奏」同一組：看得出是哪個會議，不靠顏色。 */
const EVENT_ICONS = { plan: 'calendar', review: 'check', retro: 'restore' } as const satisfies Record<NonNullable<DayEvent>, IconName>;

// 英文附在第 3 節「一個衝刺的節奏」：那裡才是教這幾個會議的地方，圖例只是對照。
const EVENT_NAMES: Readonly<Record<NonNullable<DayEvent>, string>> = { plan: '衝刺規劃', review: '衝刺審查', retro: '衝刺回顧' };

/** 十個工作天：第一天衝刺規劃，最後兩天審查與回顧；每天都有站會，不另外標。 */
const DAYS: readonly DayEvent[] = ['plan', undefined, undefined, undefined, undefined, undefined, undefined, undefined, 'review', 'retro'];

/** 「衝刺」：兩週十個工作天的長條，標出規劃、審查與回顧落在哪裡。 */
export function SprintMock() {
  return (
    <figure className={styles.figure} aria-label="兩週衝刺的示意圖">
      <div className={styles.frame} aria-hidden="true">
        <p className={styles.goal}>
          <Icon name="check" />
          衝刺目標：會員可以登入並重設密碼
        </p>
        <div className={styles.days}>
          {DAYS.map((event, index) => (
            <span key={index} className={styles.day} data-event={event}>
              {event !== undefined && <Icon name={EVENT_ICONS[event]} />}
            </span>
          ))}
        </div>
        <p className={styles.dayLabels}>
          <span>第 1 天</span>
          <span>第 10 天</span>
        </p>
      </div>
      <figcaption>
        <ul className={styles.legend}>
          {(['plan', 'review', 'retro'] as const).map((event) => (
            <li key={event} className={styles.legendItem}>
              <Icon name={EVENT_ICONS[event]} />
              {EVENT_NAMES[event]}
            </li>
          ))}
          <li className={styles.legendItem}>空白的格子：做事的日子，每天開每日站會</li>
        </ul>
      </figcaption>
    </figure>
  );
}

function MockRows({ points }: { readonly points: readonly number[] }) {
  return points.map((point, index) => (
    <span key={index} className={styles.row}>
      <span className={styles.line} />
      <span className={styles.point}>{point}</span>
    </span>
  ));
}

/** 「待辦清單」：產品待辦清單（很多、排好優先順序）與這個衝刺要做的（挑出來的幾個）。 */
export function BacklogMock() {
  return (
    <figure className={styles.figure} aria-label="產品待辦清單與衝刺待辦清單的示意圖">
      <div className={styles.frame} aria-hidden="true">
        <div className={styles.lists}>
          <span className={styles.list}>
            <span className={styles.listHead}>產品待辦清單</span>
            <MockRows points={[5, 3, 8, 2, 5]} />
          </span>
          <span className={styles.list}>
            <span className={styles.listHead}>這個衝刺要做的</span>
            <MockRows points={[5, 3, 8]} />
          </span>
        </div>
      </div>
      <figcaption>
        <ul className={styles.legend}>
          <li className={styles.legendItem}>
            <Icon name="arrowUp" />
            最上面的最重要
          </li>
          <li className={styles.legendItem}>
            <Icon name="chevronRight" />
            從上面挑到裝不下為止，旁邊的數字是故事點數（Story Points）
          </li>
        </ul>
      </figcaption>
    </figure>
  );
}

// 長條的長度寫在 ScrumFigures.module.css 的 .barFill[data-points]：改這裡的點數要一起改。
const SPRINTS: readonly { readonly name: string; readonly done: number; readonly total: number }[] = [
  { name: '衝刺 1', done: 12, total: 20 },
  { name: '衝刺 2', done: 16, total: 20 },
  { name: '衝刺 3', done: 18, total: 20 },
];

/** 「故事點數與速度」：最近幾個衝刺各做完幾點，畫成長條，像規劃頁每個週期的「估計 x／y」。 */
export function PointsMock() {
  return (
    <figure className={styles.figure} aria-label="最近三個衝刺做完的點數">
      <div className={styles.frame} aria-hidden="true">
        <div className={styles.sprints}>
          {SPRINTS.map((sprint) => (
            <span key={sprint.name} className={styles.sprintRow}>
              <span>{sprint.name}</span>
              <span className={styles.bar}>
                <span className={styles.barFill} data-points={sprint.done} />
              </span>
              <span>{`估計 ${String(sprint.done)}／${String(sprint.total)}`}</span>
            </span>
          ))}
        </div>
      </div>
      <figcaption>
        <ul className={styles.legend}>
          <li className={styles.legendItem}>
            <Icon name="info" />
            數字是假的範例：最近幾次大約做完 12、16、18 點，下一個衝刺大約排 16 點上下
          </li>
        </ul>
      </figcaption>
    </figure>
  );
}
