import { Icon, type IconName } from '../../../../components/Icon/Icon';
import styles from './ScrumFigures.module.css';
import { Trans, useLingui } from '@lingui/react/macro';
import { msg } from '@lingui/core/macro';
import type { MessageDescriptor } from '@lingui/core';
import { lazyLabels } from '../../../../i18n/lazyLabels';

/*
 * Scrum 章的示意圖：衝刺的節奏、兩份待辦清單、最近幾個衝刺做完多少點。
 * 都是灰色的形狀加文字，不是真的畫面（也不是真的資料）；整個框 aria-hidden，意思寫在圖例與旁邊的文字。
 */

type DayEvent = 'plan' | 'review' | 'retro' | undefined;

/** 會議的圖示和第 3 節「一個衝刺的節奏」同一組：看得出是哪個會議，不靠顏色。 */
const EVENT_ICONS = { plan: 'calendar', review: 'check', retro: 'restore' } as const satisfies Record<NonNullable<DayEvent>, IconName>;

// 英文附在第 3 節「一個衝刺的節奏」：那裡才是教這幾個會議的地方，圖例只是對照。
const EVENT_NAMES = lazyLabels<NonNullable<DayEvent>>({ plan: msg`衝刺規劃`, review: msg`衝刺審查`, retro: msg`衝刺回顧` });

/** 十個工作天：第一天衝刺規劃，最後兩天審查與回顧；每天都有站會，不另外標。 */
const DAYS: readonly DayEvent[] = ['plan', undefined, undefined, undefined, undefined, undefined, undefined, undefined, 'review', 'retro'];

/** 「衝刺」：兩週十個工作天的長條，標出規劃、審查與回顧落在哪裡。 */
export function SprintMock() {
  const { t } = useLingui();
  return (
    <figure className={styles.figure} aria-label={t`兩週衝刺的示意圖`}>
      <div className={styles.frame} aria-hidden="true">
        <p className={styles.goal}><Trans>
          <Icon name="check" />
          衝刺目標：會員可以登入並重設密碼
        </Trans></p>
        <div className={styles.days}>
          {DAYS.map((event, index) => (
            <span key={index} className={styles.day} data-event={event}>
              {event !== undefined && <Icon name={EVENT_ICONS[event]} />}
            </span>
          ))}
        </div>
        <p className={styles.dayLabels}>
          <span><Trans>第 1 天</Trans></span>
          <span><Trans>第 10 天</Trans></span>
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
          <li className={styles.legendItem}><Trans>空白的格子：做事的日子，每天開每日站會</Trans></li>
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
  const { t } = useLingui();
  return (
    <figure className={styles.figure} aria-label={t`產品待辦清單與衝刺待辦清單的示意圖`}>
      <div className={styles.frame} aria-hidden="true">
        <div className={styles.lists}>
          <span className={styles.list}>
            <span className={styles.listHead}><Trans>產品待辦清單</Trans></span>
            <MockRows points={[5, 3, 8, 2, 5]} />
          </span>
          <span className={styles.list}>
            <span className={styles.listHead}><Trans>這個衝刺要做的</Trans></span>
            <MockRows points={[5, 3, 8]} />
          </span>
        </div>
      </div>
      <figcaption>
        <ul className={styles.legend}>
          <li className={styles.legendItem}><Trans>
            <Icon name="arrowUp" />
            最上面的最重要
          </Trans></li>
          <li className={styles.legendItem}><Trans>
            <Icon name="chevronRight" />
            從上面挑到裝不下為止，旁邊的數字是故事點數（Story Points）
          </Trans></li>
        </ul>
      </figcaption>
    </figure>
  );
}

// 長條的長度寫在 ScrumFigures.module.css 的 .barFill[data-points]：改這裡的點數要一起改。
const SPRINTS: readonly { readonly name: MessageDescriptor; readonly done: number; readonly total: number }[] = [
  { name: msg`衝刺 1`, done: 12, total: 20 },
  { name: msg`衝刺 2`, done: 16, total: 20 },
  { name: msg`衝刺 3`, done: 18, total: 20 },
];

/** 「故事點數與速度」：最近幾個衝刺各做完幾點，畫成長條，像規劃頁每個週期的「估計 x／y」。 */
export function PointsMock() {
  const { t, i18n } = useLingui();
  return (
    <figure className={styles.figure} aria-label={t`最近三個衝刺做完的點數`}>
      <div className={styles.frame} aria-hidden="true">
        <div className={styles.sprints}>
          {SPRINTS.map((sprint) => {
            const { done, total } = sprint;
            return (
              <span key={sprint.name.id} className={styles.sprintRow}>
                <span>{i18n._(sprint.name)}</span>
                <span className={styles.bar}>
                  <span className={styles.barFill} data-points={done} />
                </span>
                <span>{t`估計 ${done}／${total}`}</span>
              </span>
            );
          })}
        </div>
      </div>
      <figcaption>
        <ul className={styles.legend}>
          <li className={styles.legendItem}><Trans>
            <Icon name="info" />
            數字是假的範例：最近幾次大約做完 12、16、18 點，下一個衝刺大約排 16 點上下
          </Trans></li>
        </ul>
      </figcaption>
    </figure>
  );
}
