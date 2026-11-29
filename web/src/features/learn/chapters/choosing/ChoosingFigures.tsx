import { Icon } from '../../../../components/Icon/Icon';
import { Marker } from '../../../help/HelpVisuals';
import styles from './ChoosingFigures.module.css';

/*
 * 三個問題的判斷圖：一個問題一列，右邊是每種答案走向哪一種方式。
 * 整張圖是一個有序清單（報讀軟體照樣讀得懂），不是裝飾，所以不加 aria-hidden。
 */

interface Answer {
  readonly when: string;
  readonly result: string;
}

interface Question {
  readonly n: number;
  readonly ask: string;
  readonly answers: readonly Answer[];
}

const QUESTIONS: readonly Question[] = [
  {
    n: 1,
    ask: '範圍一開始就定得下來嗎？',
    answers: [
      { when: '定得下來，變動很少', result: '階段式也行' },
      { when: '定不下來，要邊做邊看', result: '看板或 Scrum' },
    ],
  },
  {
    n: 2,
    ask: '多久交付一次？',
    answers: [
      { when: '每一兩週交一批', result: 'Scrum' },
      { when: '做完一件交一件', result: '看板' },
      { when: '最後一次交', result: '階段式' },
    ],
  },
  {
    n: 3,
    ask: '要不要等客戶或別人核准？',
    answers: [
      { when: '有明確的關卡，要簽核才能往下', result: '階段式或混合式' },
      { when: '不太需要', result: '照前兩題選的' },
    ],
  },
];

/** 「用三個問題判斷」：依序回答，答案指向方式。 */
export function DecisionFigure() {
  return (
    <figure className={styles.figure}>
      <ol className={styles.questions} aria-label="三個問題與答案走向的方式">
        {QUESTIONS.map((question) => (
          <li key={question.n} className={styles.question}>
            <span className={styles.ask}>
              <Marker n={question.n} />
              <strong>{question.ask}</strong>
            </span>
            <ul className={styles.answers}>
              {question.answers.map((answer) => (
                <li key={answer.when} className={styles.answer}>
                  <span className={styles.when}>{answer.when}</span>
                  <Icon name="chevronRight" />
                  {/* 箭頭是裝飾，報讀軟體要靠這個字分出條件和結果。 */}
                  <span className="visually-hidden">，選</span>
                  <span className={styles.result}>{answer.result}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </figure>
  );
}
