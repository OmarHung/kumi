import { Icon } from '../../../../components/Icon/Icon';
import { Marker } from '../../../help/HelpVisuals';
import styles from './ChoosingFigures.module.css';
import { Trans, useLingui } from '@lingui/react/macro';
import { msg } from '@lingui/core/macro';
import type { MessageDescriptor } from '@lingui/core';

/*
 * 三個問題的判斷圖：一個問題一列，右邊是每種答案走向哪一種方式。
 * 整張圖是一個有序清單（報讀軟體照樣讀得懂），不是裝飾，所以不加 aria-hidden。
 */

interface Answer {
  readonly when: MessageDescriptor;
  readonly result: MessageDescriptor;
}

interface Question {
  readonly n: number;
  readonly ask: MessageDescriptor;
  readonly answers: readonly Answer[];
}

const QUESTIONS: readonly Question[] = [
  {
    n: 1,
    ask: msg`範圍一開始就定得下來嗎？`,
    answers: [
      { when: msg`定得下來，變動很少`, result: msg`階段式也行` },
      { when: msg`定不下來，要邊做邊看`, result: msg`看板或 Scrum` },
    ],
  },
  {
    n: 2,
    ask: msg`多久交付一次？`,
    answers: [
      { when: msg`每一兩週交一批`, result: msg`Scrum` },
      { when: msg`做完一件交一件`, result: msg`看板` },
      { when: msg`最後一次交`, result: msg`階段式` },
    ],
  },
  {
    n: 3,
    ask: msg`要不要等客戶或別人核准？`,
    answers: [
      { when: msg`有明確的關卡，要簽核才能往下`, result: msg`階段式或混合式` },
      { when: msg`不太需要`, result: msg`照前兩題選的` },
    ],
  },
];

/** 「用三個問題判斷」：依序回答，答案指向方式。 */
export function DecisionFigure() {
  const { t, i18n } = useLingui();
  return (
    <figure className={styles.figure}>
      <ol className={styles.questions} aria-label={t`三個問題與答案走向的方式`}>
        {QUESTIONS.map((question) => (
          <li key={question.n} className={styles.question}>
            <span className={styles.ask}>
              <Marker n={question.n} />
              <strong>{i18n._(question.ask)}</strong>
            </span>
            <ul className={styles.answers}>
              {question.answers.map((answer) => (
                <li key={answer.when.id} className={styles.answer}>
                  <span className={styles.when}>{i18n._(answer.when)}</span>
                  <Icon name="chevronRight" />
                  {/* 箭頭是裝飾，報讀軟體要靠這個字分出條件和結果。 */}
                  <span className="visually-hidden"><Trans>，選</Trans></span>
                  <span className={styles.result}>{i18n._(answer.result)}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </figure>
  );
}
