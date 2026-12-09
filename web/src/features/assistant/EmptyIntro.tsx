import { t } from '@lingui/core/macro';
import { Button } from '../../components/Button/Button';
import styles from './Assistant.module.css';


interface EmptyIntroProps {
  readonly onPick: (text: string) => void;
  readonly hasItem: boolean;
  /** 不選專案的對話。 */
  readonly isOrganization?: boolean;
}

/** 例子：專案、選了項目、不選專案（問模板、規劃，請助理開新專案；只有組織管理員建得成）各一組。 */
function examplesOf(isOrganization: boolean, hasItem: boolean): readonly string[] {
  if (isOrganization) return [t`有哪些內建模板，各適合什麼情況`, t`我現在有哪些專案`, t`幫我規劃一個網站改版的新專案`];
  if (hasItem) return [t`整理這個項目的重點`, t`草擬一則回覆留言`, t`這個項目下一步該做什麼`];
  return [t`幫我建一個任務，派給適合的人`, t`把這份需求拆成幾個任務`, t`加一個「客戶」單選欄位`];
}

function introOf(isOrganization: boolean): string {
  if (isOrganization) {
    return t`不選專案時，助理可以介紹內建的模板、幫你規劃專案的結構，也能提出新專案的建議，你按「建立專案」才會建立（只有組織管理員建得成）。它不會讀專案裡的項目。`;
  }
  return t`告訴助理你想做的事：建任務並派給適合的人、把需求拆成幾個任務、把同事加進專案、調整專案的設定。助理會讀專案的成員與設定，提出建議讓你確認，你按了「全部建立」或核准變更集才會生效，它不會直接改任何東西。選了項目時，助理也能讀那個項目、建議怎麼改（你按「套用」才會改）。`;
}

/** 沒有對話或還沒送過訊息時的說明與三個例子。按例子是填進輸入框，不直接送：讓人先看過、改過再送。 */
export function EmptyIntro({ onPick, hasItem, isOrganization = false }: EmptyIntroProps) {
  return (
    <section className={styles.intro} aria-label={t`AI 助理的說明`} data-content-start>
      <p className={styles.introText}>{introOf(isOrganization)}</p>
      <ul className={styles.examples} aria-label={t`例子`}>
        {examplesOf(isOrganization, hasItem).map((example) => (
          <li key={example}>
            <Button
              size="sm"
              onClick={() => {
                onPick(example);
              }}
            >
              {example}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
