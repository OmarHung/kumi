import { Link } from 'react-router';
import { HelpLead, HelpNote } from '../../help/HelpParts';
import { FaqItem, IconList, StepFlow, Tiles, UiButton } from '../../help/HelpVisuals';
import { KumiTip, LearnSection, References } from '../LearnParts';
import { learnChapterPath } from '../learnChapters';
import { BacklogMock, PointsMock, SprintMock } from './scrum/ScrumFigures';
import { SCRUM_REFERENCES } from './scrum/references';
import { Trans, useLingui } from '@lingui/react/macro';

/*
 * Scrum 章。Scrum 的衝刺在 Kumi 裡是「週期」；Kumi 沒有燃盡圖與速度圖，用規劃頁每個週期的「估計 x／y」代替。
 * 流程照「Scrum 衝刺」模板：待辦、進行中、審查中、測試中、完成，另有取消。
 */

function Sprint() {
  const { t } = useLingui();
  return (
    <LearnSection id="sprint" title={t`1. 衝刺（Sprint）：固定長度的一段時間`} level="basic" isContentStart>
      <SprintMock />
      <p><Trans>Scrum 把工作切成一段一段固定長度的時間，叫衝刺，最長一個月，兩週最常見。每個衝刺有一個目標（Sprint Goal），開始後不加會危及目標的工作，做完再開下一個。</Trans></p>
      <KumiTip><Trans>
        Kumi 裡一個衝刺就是一個「週期」，有開始日與結束日，週期之間不能重疊。到專案的 <UiButton icon="calendar">規劃</UiButton> 頁新增。
      </Trans></KumiTip>
    </LearnSection>
  );
}

function Roles() {
  const { t } = useLingui();
  return (
    <LearnSection id="roles" title={t`2. 三個角色`} level="basic">
      <Tiles
        label={t`Scrum 的三個角色`}
        tiles={[
          { key: 'po', icon: 'overview', title: t`產品負責人（Product Owner）`, hint: t`決定做什麼、先做哪個` },
          { key: 'sm', icon: 'settings', title: 'Scrum Master', hint: t`幫團隊把方法用好、排除阻礙` },
          { key: 'dev', icon: 'members', title: t`開發人員（Developers）`, hint: t`實際把工作做出來` },
        ]}
      />
      <p><Trans>小團隊一個人可以身兼兩個角色，但「決定做什麼」和「怎麼做」最好分開，才不會自己指派自己。Scrum Guide 2020 把它們叫做「課責」（Accountabilities），同一個團隊、沒有上下之分。</Trans></p>
    </LearnSection>
  );
}

function Events() {
  const { t } = useLingui();
  return (
    <LearnSection id="events" title={t`3. 一個衝刺的節奏`} level="basic">
      <StepFlow
        label={t`衝刺的四個會議`}
        steps={[
          { key: 'plan', icon: 'calendar', title: t`衝刺規劃（Sprint Planning）`, detail: t`第一天：定目標、挑工作` },
          { key: 'daily', icon: 'members', title: t`每日站會（Daily Scrum）`, detail: t`每天 15 分鐘：做了什麼、卡在哪` },
          { key: 'review', icon: 'check', title: t`衝刺審查（Sprint Review）`, detail: t`和關係人（Stakeholder）看成果，決定接下來調整什麼` },
          { key: 'retro', icon: 'restore', title: t`衝刺回顧（Sprint Retrospective）`, detail: t`檢討做事的方式` },
        ]}
      />
      <p><Trans>回顧不要只是聊聊，要留下一兩個下個衝刺真的會做的改進。</Trans></p>
      <KumiTip><Trans>
        回顧決定的改進，可以直接在專案裡建成項目、排進下一個週期，才不會講完就忘。
      </Trans></KumiTip>
    </LearnSection>
  );
}

function Backlog() {
  const { t } = useLingui();
  return (
    <LearnSection id="backlog" title={t`4. 兩份待辦清單（Backlog）`} level="advanced">
      <BacklogMock />
      <p><Trans>產品待辦清單（Product Backlog）裝著所有想做的事、依重要性排好；衝刺開始時從最上面挑出這個衝刺要做的，就是衝刺待辦清單（Sprint Backlog）。衝刺中途不加會危及衝刺目標的工作；範圍（Scope）要調整，和產品負責人談。常見的做法是拿掉同樣大小的另一件。</Trans></p>
      <KumiTip><Trans>
        沒有排進週期的項目就是產品待辦清單，排進週期就是這個衝刺要做的。項目清單的篩選選「週期」，挑目前的週期，就只看這個衝刺。
      </Trans></KumiTip>
    </LearnSection>
  );
}

function DefinitionOfDone() {
  const { t } = useLingui();
  return (
    <LearnSection id="definition-of-done" title={t`5. 完成的定義（Definition of Done，DoD）`} level="advanced">
      <StepFlow
        label={t`Scrum 衝刺模板的流程`}
        steps={[
          { key: 'todo', icon: 'stateNotStarted', title: t`待辦` },
          { key: 'doing', icon: 'stateInProgress', title: t`進行中` },
          { key: 'review', icon: 'search', title: t`審查中`, detail: t`程式審查` },
          { key: 'test', icon: 'check', title: t`測試中`, detail: t`測試（Testing）或驗收（Acceptance）` },
          { key: 'done', icon: 'stateDone', title: t`完成` },
        ]}
      />
      <p><Trans>退回：審查或測試沒過就回到進行中；衝刺中途被擠掉，放回待辦；任何還沒完成的都能取消。</Trans></p>
      <p><Trans>
        完成的定義由團隊訂，是共同認定「做完了」要符合的標準，例如程式審查過、測試過、說明更新了，測試通常是其中一項。
      </Trans></p>
      <KumiTip><Trans>
        這個模板預設要經過「測試中」：審查中是程式審查，測試中才是測試。不用另外測的（史詩、文件類的任務），審查過了可以直接完成，哪些能略過要寫進完成的定義。模板限制轉換，看板上「進行中」不能直接拖到「完成」，要先經過「審查中」。完成的定義寫在專案的「資訊」頁（專案管理者才能編輯，看得到專案的人都能讀）。
      </Trans></KumiTip>
    </LearnSection>
  );
}

function StoryPoints() {
  const { t } = useLingui();
  return (
    <LearnSection id="story-points" title={t`6. 故事點數與團隊速度（Velocity）`} level="advanced">
      <PointsMock />
      <p><Trans>故事點數用相對的大小估工作（這個故事是那個的兩倍大），不是小時。同一個專案先約定「估計」的單位：Scrum 衝刺模板填點數，接案專案、客戶維運填小時。一個衝刺做完的點數加起來，就是團隊速度；看最近幾次的數字，推下一個衝刺大概排多少。</Trans></p>
      <KumiTip><Trans>
        點數填在項目的「估計」欄。Kumi 沒有燃盡圖（Burndown Chart）與速度圖；<UiButton icon="calendar">規劃</UiButton> 頁每個週期都有「完成 x／y」與「估計 x／y」，看最近幾個週期就是速度。怎麼估，看
        <Link to={learnChapterPath('breakdown', 'estimate')}>拆工作與排優先</Link>。
      </Trans></KumiTip>
    </LearnSection>
  );
}

function HandsOn() {
  const { t } = useLingui();
  return (
    <LearnSection id="hands-on" title={t`7. 在 Kumi 裡動手做`} level="kumi">
      <StepFlow
        label={t`用 Kumi 跑一個衝刺`}
        steps={[
          { key: 'create', icon: 'add', title: t`新增專案`, detail: t`模板選「Scrum 衝刺」，勾「附上範例項目」` },
          { key: 'cycle', icon: 'calendar', title: t`新增週期`, detail: t`規劃頁的「新增週期」，兩週` },
          { key: 'plan', icon: 'move', title: t`把故事排進週期`, detail: t`項目的「週期」欄選這個週期` },
          { key: 'board', icon: 'board', title: t`每天看看板`, detail: t`卡片拖到下一欄` },
          { key: 'end', icon: 'check', title: t`結束時看規劃頁`, detail: t`完成與估計各幾個` },
        ]}
      />
      <IconList
        label={t`可以直接對 AI 助理說的話`}
        items={[
          { key: 'plan', icon: 'quote', children: t`「把這三個故事排進下一個週期」` },
          { key: 'retro', icon: 'quote', children: t`「把回顧決定的兩件事建成任務，排進下一個週期」` },
          { key: 'points', icon: 'quote', children: t`「把 WEB-12 的估計改成 5 點」` },
        ]}
      />
      <HelpNote><Trans>需要組織先開 AI；助理只提出建議，按「套用」（新增項目是「建立」或「全部建立」）才會改。</Trans></HelpNote>
    </LearnSection>
  );
}

function Mistakes() {
  const { t } = useLingui();
  return (
    <LearnSection id="mistakes" title={t`8. 常見的錯誤`} level="advanced">
      <FaqItem question={t`衝刺中間一直加新工作。`}><Trans>衝刺的承諾是目標，不是清單。範圍真的要調整，和產品負責人談；常見的做法是先拿掉同樣大小的一件。</Trans></FaqItem>
      <FaqItem question={t`每個衝刺都做不完。`}><Trans>排太滿了。看最近幾個週期實際完成的點數，下一個衝刺照那個數字排，不要樂觀估計。</Trans></FaqItem>
      <FaqItem question={t`卡片都停在審查中或測試中。`}><Trans>審查與測試也是工作，要排時間。每日站會先問「誰在等誰」，把卡住的先處理。</Trans></FaqItem>
      <FaqItem question={t`回顧開完就沒下文。`}><Trans>一次只選一兩個改進，建成項目、排進下一個週期，並指定負責人。</Trans></FaqItem>
      <FaqItem question={t`每個人的「完成」不一樣。`}><Trans>把完成的定義寫在專案的「資訊」頁（專案管理者才能編輯，大家都能讀），所有人照同一份。</Trans></FaqItem>
    </LearnSection>
  );
}

function ReferencesSection() {
  const { t } = useLingui();
  return (
    <LearnSection id="references" title={t`延伸閱讀`}>
      <References items={SCRUM_REFERENCES} />
    </LearnSection>
  );
}

/** 學習中心「Scrum」：衝刺、角色、會議、待辦清單、完成的定義與故事點數，以及在 Kumi 裡怎麼跑一個衝刺。 */
export function Scrum() {
  return (
    <>
      <HelpLead><Trans>想用固定節奏交付、每兩週回頭檢討一次？讀完這一章會知道 Scrum 的基本做法，大約 10 分鐘。</Trans></HelpLead>
      <Sprint />
      <Roles />
      <Events />
      <Backlog />
      <DefinitionOfDone />
      <StoryPoints />
      <HandsOn />
      <Mistakes />
      <ReferencesSection />
    </>
  );
}
