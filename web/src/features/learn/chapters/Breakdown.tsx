import { Link } from 'react-router';
import { HelpLead, HelpNote } from '../../help/HelpParts';
import { FaqItem, IconList, StepFlow, Tiles, UiButton } from '../../help/HelpVisuals';
import { KumiTip, LearnSection, References } from '../LearnParts';
import { learnChapterPath } from '../learnChapters';
import { LevelsFigure, SizeFigure, StoryFigure } from './breakdown/BreakdownFigures';
import { BREAKDOWN_REFERENCES } from './breakdown/references';
import { Trans, useLingui } from '@lingui/react/macro';

/*
 * 拆工作與排優先：每一種方式都用得到的基本功。
 * 範例一律是假的（範例：會員登入）；Kumi 的欄位與按鈕名稱照畫面與 blueprint 寫。
 */

function Levels() {
  const { t } = useLingui();
  return (
    <LearnSection id="levels" title={t`1. 由大到小拆`} level="basic" isContentStart>
      <LevelsFigure />
      <p><Trans>
        把大目標一層一層拆開，直到每一塊都能交給一個人去做，這個做法叫工作分解結構（Work Breakdown Structure，WBS）。拆夠小的標準：一個人幾天內做得完，而且做完看得出來。
      </Trans></p>
      <KumiTip>
        <p><Trans>
          項目的「類型」決定能掛在誰底下：Scrum 衝刺模板的史詩 → 故事 → 任務，任務只能掛在故事下面。在項目頁的「上層項目」欄位選。
        </Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Stories() {
  const { t } = useLingui();
  return (
    <LearnSection id="stories" title={t`2. 使用者故事（User Story）與驗收條件（Acceptance Criteria）`} level="basic">
      <StoryFigure />
      <p><Trans>「身為誰，我想要什麼，以便得到什麼」三句話，說清楚做給誰、為了什麼。驗收條件則是動工前先講好「怎樣才算做完」，之後才不會各說各話。</Trans></p>
      <KumiTip>
        <p><Trans>Scrum 衝刺模板的「故事」有一個「驗收條件」欄位，就是放這個用的。</Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Owner() {
  const { t } = useLingui();
  return (
    <LearnSection id="owner" title={t`3. 一件事只有一個負責人（Owner）`} level="basic">
      <StepFlow
        label={t`一件事怎麼分工`}
        steps={[
          { key: 'owner', icon: 'account', title: t`一個負責人`, detail: t`對這件事做完負責，進度找他` },
          { key: 'others', icon: 'mention', title: t`其他人用留言與提及`, detail: t`提供意見、需要時被叫來幫忙` },
          { key: 'follow', icon: 'following', title: t`想知道進度就關注`, detail: t`有變動會通知，不用也變成負責人` },
        ]}
      />
      <p><Trans>兩個人同時負責，常常變成兩個人都以為對方會做。真的要兩個人做，就拆成兩件事，各一個負責人。</Trans></p>
      <KumiTip>
        <p><Trans>項目的「負責人」欄位只能選一個人；其他人在項目頁用留言提及（打 @），或按關注。</Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Invest() {
  const { t } = useLingui();
  return (
    <LearnSection id="invest" title={t`4. 拆得好不好：INVEST`} level="advanced">
      <IconList
        label={t`INVEST 六項檢查`}
        items={[
          { key: 'independent', icon: 'subItem', children: t`獨立（Independent）：不用等別的故事做完才能開始` },
          { key: 'negotiable', icon: 'edit', children: t`可商量（Negotiable）：寫的是目的，做法還能討論` },
          { key: 'valuable', icon: 'check', children: t`有價值（Valuable）：使用者或客戶看得出好處` },
          { key: 'estimable', icon: 'table', children: t`估得出來（Estimable）：團隊對大小有個底` },
          { key: 'small', icon: 'filter', children: t`夠小（Small）：一個週期內做得完` },
          { key: 'testable', icon: 'success', children: t`可驗證（Testable）：有驗收條件，做完能判斷對不對` },
        ]}
      />
      <HelpNote><Trans>估不出來通常是太大或不清楚：拆小，或先花一小段時間查清楚再回來估。</Trans></HelpNote>
    </LearnSection>
  );
}

function Estimate() {
  const { t } = useLingui();
  return (
    <LearnSection id="estimate" title={t`5. 估計（Estimation）：大小，不是工時`} level="advanced">
      <SizeFigure />
      <p><Trans>
        故事點數（Story Points）是相對的大小：這件事比那件事大幾倍。常用 1、2、3、5、8 這樣越來越稀疏的數字，因為越大的事越估不準，不必假裝精確。
      </Trans></p>
      <p><Trans>規劃撲克（Planning Poker）：每個人先各自在心裡選一個點數，同時亮出來；差很多的人講理由，再重估一次，通常一兩輪就會收斂。</Trans></p>
      <KumiTip>
        <p><Trans>
          同一個專案先約定「估計」的單位：Scrum 衝刺模板填點數，接案專案、客戶維運填小時。在項目的核心欄位「估計」填。專案頁的「規劃」頁，每個週期會顯示「估計 x／y」，看最近幾個週期完成了多少，就是團隊大概的容量；Kumi 沒有另外的燃盡圖（Burndown Chart）與速度圖（Velocity Chart）。
        </Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Priority() {
  const { t } = useLingui();
  return (
    <LearnSection id="priority" title={t`6. 排優先（Prioritization）`} level="advanced">
      <Tiles
        label={t`MoSCoW 四類`}
        tiles={[
          { key: 'must', icon: 'warning', title: t`必須`, hint: t`Must Have：沒有它這次就算失敗` },
          { key: 'should', icon: 'check', title: t`應該`, hint: t`Should Have：很重要，但沒有也撐得過去` },
          { key: 'could', icon: 'add', title: t`可以`, hint: t`Could Have：有餘力再做` },
          { key: 'wont', icon: 'stateCanceled', title: t`這次不做`, hint: t`Won't Have (This Time)：明確寫下來，不是忘了` },
        ]}
      />
      <p><Trans>先分類，再從「必須」開始做。「這次不做」寫下來，才不會一直被追問。</Trans></p>
      <IconList
        label={t`RICE 與 ICE 打分`}
        items={[
          { key: 'rice', icon: 'table', children: t`RICE：影響人數（Reach）× 影響程度（Impact）× 把握（Confidence）÷ 力氣（Effort），分數高的先做` },
          { key: 'ice', icon: 'filter', children: t`ICE：只看影響、把握與容易程度（Ease），比較快` },
        ]}
      />
      <KumiTip>
        <p><Trans>項目的「優先度」欄位有未設定、低、中、高、緊急。分數是幫助討論，不是替你決定。</Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Dates() {
  const { t } = useLingui();
  return (
    <LearnSection id="dates" title={t`7. 開始日與到期日`} level="advanced">
      <IconList
        label={t`日期怎麼設才有意義`}
        items={[
          { key: 'due', icon: 'calendar', children: t`到期日：只在真的有人在等的時候設，例如客戶約定、活動日期；每件都設，就分不出哪個真的急` },
          { key: 'start', icon: 'timeline', children: t`開始日：要拉出一段期間（例如三天的設計）才需要，加上到期日就是一條長條` },
          { key: 'none', icon: 'close', children: t`沒有人在等的事不要硬設日期，用優先度與週期排先後` },
        ]}
      />
      <KumiTip>
        <p><Trans>
          有到期日的項目會算進<Link to="/overview">專案總覽</Link>的「快到期」（7 天內）與「已過期」；有開始日加到期日的，時間軸版面畫成長條。
        </Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function HandsOn() {
  const { t } = useLingui();
  return (
    <LearnSection id="hands-on" title={t`8. 在 Kumi 裡動手做`} level="kumi">
      <StepFlow
        label={t`請 AI 助理把需求拆開`}
        steps={[
          { key: 'paste', icon: 'sparkles', title: t`貼上一段需求`, detail: t`專案頁上方的「AI 助理」，或每一頁右下角` },
          { key: 'card', icon: 'fileDocument', title: t`助理提出新增項目建議`, detail: t`史詩、故事、任務與建議的負責人、到期日` },
          {
            key: 'create',
            icon: 'check',
            title: t`你看過再建立`,
            detail: (
              <Trans>
                按 <UiButton>全部建立</UiButton>（只有一項時叫「建立」）
              </Trans>
            ),
          },
        ]}
      />
      <IconList
        label={t`可以對 AI 助理說的話`}
        items={[
          { key: 'split', icon: 'quote', children: t`「把這段需求拆成史詩、故事和任務，故事要寫驗收條件」` },
          { key: 'owner', icon: 'quote', children: t`「幫每個任務建議負責人，下個月十號前要完成」` },
          { key: 'estimate', icon: 'quote', children: t`「幫這些故事估點數，用 1、2、3、5、8」` },
        ]}
      />
      <HelpNote><Trans>
        需要組織先開 AI；助理只提出建議，按「套用」（新增項目是「建立」，一次多項是「全部建立」）才會改。選哪種方式見<Link to={learnChapterPath('choosing')}>怎麼選一種方式</Link>。
      </Trans></HelpNote>
    </LearnSection>
  );
}

function Mistakes() {
  const { t } = useLingui();
  return (
    <LearnSection id="mistakes" title={t`9. 常見的錯誤`} level="advanced">
      <FaqItem question={t`任務拆得太大，一個要做兩週。`}><Trans>
        做到一半看不出進度，也很難交接。拆到幾天內能做完，每天都有東西可以勾掉。
      </Trans></FaqItem>
      <FaqItem question={t`把點數當工時，一點等於一小時。`}><Trans>
        點數是團隊內部相對的大小，不同團隊不能比。要排行程就看過去每個週期實際完成幾點。
      </Trans></FaqItem>
      <FaqItem question={t`所有事情都標「必須」或「緊急」。`}><Trans>
        全部都急就等於沒有優先度。逼自己每一類只放真正的幾件，其他往後。
      </Trans></FaqItem>
      <FaqItem question={t`寫「改善登入」這種標題，沒有驗收條件。`}><Trans>
        做的人和驗收的人理解不同，就會反覆修改。標題用動詞開頭說清楚做什麼，驗收條件寫成可以逐條勾的句子。
      </Trans></FaqItem>
    </LearnSection>
  );
}

function Further() {
  const { t } = useLingui();
  return (
    <LearnSection id="references" title={t`延伸閱讀`}>
      <References items={BREAKDOWN_REFERENCES} />
    </LearnSection>
  );
}

/** 學習中心「拆工作與排優先」：拆層級、寫故事、單一負責人、估計與排優先，每一種方式都用得到。 */
export function Breakdown() {
  return (
    <>
      <HelpLead><Trans>每種方式都用得到的基本功。大約十分鐘，讀完你會把一個大需求拆成做得完的小塊、指給一個人、估大小、排出先後。</Trans></HelpLead>
      <Levels />
      <Stories />
      <Owner />
      <Invest />
      <Estimate />
      <Priority />
      <Dates />
      <HandsOn />
      <Mistakes />
      <Further />
    </>
  );
}
