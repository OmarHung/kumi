import type { ReactNode } from 'react';
import { Icon } from '../../../../components/Icon/Icon';
import { Marker } from '../../../help/HelpVisuals';
import styles from './KanbanFigures.module.css';

/*
 * 看板章的示意圖：用灰色的欄與卡片畫「看板長什麼樣」與「限制同時進行」。
 * 不是截圖，也不是可以按的介面：整張 aria-hidden，意思寫在旁邊的圖例。
 */

function MockCard() {
  return (
    <span className={styles.card}>
      <span className={styles.line} />
      <span className={styles.line} data-width="short" />
    </span>
  );
}

interface MockColumnProps {
  readonly name: string;
  readonly count: number;
  readonly isOver?: boolean;
  readonly marker?: number;
}

function MockColumn({ name, count, isOver = false, marker }: MockColumnProps) {
  return (
    <span className={styles.column} data-over={isOver ? 'true' : undefined}>
      <span className={styles.columnHead}>
        <span>{name}</span>
        {marker !== undefined ? <Marker n={marker} /> : <span>{count}</span>}
      </span>
      {count === 0 ? <span className={styles.empty} /> : Array.from({ length: count }, (_, index) => <MockCard key={index} />)}
    </span>
  );
}

const BOARD_LEGEND: readonly { readonly n: number; readonly title: string; readonly text: ReactNode }[] = [
  { n: 1, title: '欄（Column）', text: '每一欄是流程的一個狀態' },
  { n: 2, title: '卡片（Card）', text: '一張卡片是一件工作' },
  { n: 3, title: '從左往右', text: '做完一步就往右移一欄，最右邊是完成' },
];

/** 「看板長什麼樣」：四欄、幾張卡片、從左往右流。 */
export function BoardMock() {
  return (
    <figure className={styles.figure} aria-label="看板的示意圖">
      <div aria-hidden="true">
        <div className={styles.board}>
          <MockColumn name="待辦" count={3} marker={1} />
          <MockColumn name="進行中" count={2} />
          <MockColumn name="審查" count={1} />
          <MockColumn name="完成" count={2} />
        </div>
        <p className={styles.flowHint}>
          <Marker n={2} />
          卡片
          <Icon name="chevronRight" />
          <Marker n={3} />
          從左往右流
        </p>
      </div>
      <figcaption>
        <ol className={styles.legend}>
          {BOARD_LEGEND.map((item) => (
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

/** 「限制同時進行」：同樣的待辦，一邊同時開了六件，一邊只開三件。 */
export function WipMock() {
  return (
    <figure className={styles.figure} aria-label="同時進行的工作多與少的對照圖">
      <div className={styles.compare} aria-hidden="true">
        <div className={styles.compareBoard}>
          <span className={styles.compareTitle}>同時開了 6 件</span>
          <div className={styles.board}>
            <MockColumn name="進行中" count={6} isOver />
          </div>
        </div>
        <div className={styles.compareBoard}>
          <span className={styles.compareTitle}>同時只開 3 件</span>
          <div className={styles.board}>
            <MockColumn name="進行中" count={3} />
          </div>
        </div>
      </div>
      <figcaption>
        <ul className={styles.legend}>
          <li>
            <Icon name="warning" />
            <span>
              <strong>同時開了 6 件</strong>
              <span className={styles.legendText}>每一件都做一點，沒有一件做完，大家都在等</span>
            </span>
          </li>
          <li>
            <Icon name="check" />
            <span>
              <strong>同時只開 3 件</strong>
              <span className={styles.legendText}>先把手上的做完，一張一張走到完成</span>
            </span>
          </li>
        </ul>
      </figcaption>
    </figure>
  );
}
