import { Link } from 'react-router';
import { HelpLead, HelpNote } from '../../help/HelpParts';
import { FaqItem, IconList, StepFlow, UiButton } from '../../help/HelpVisuals';
import { learnChapterPath } from '../learnChapters';
import { KumiTip, LearnSection, References } from '../LearnParts';
import { HYBRID_REFERENCES } from './hybrid/references';
import { LayersFigure, WaitingMock } from './hybrid/HybridFigures';
import { Trans, useLingui } from '@lingui/react/macro';

/*
 * 混合式：外層階段與里程碑、內層看板。接案專案與客戶維運的狀態與類型名稱照
 * src/Modules/Kumi.Work/Templates/*.blueprint.yaml；改了模板，這裡一起改。
 */

function WhatIs() {
  const { t } = useLingui();
  return (
    <LearnSection id="intro" title={t`1. 兩種做法各取一半`} level="basic" isContentStart>
      <IconList
        label={t`混合式的想法`}
        items={[
          { key: 'promise', icon: 'calendar', children: t`對客戶、對老闆的承諾：講階段（Phase）與日期，這部分用階段式（Phase-Gate）` },
          { key: 'daily', icon: 'board', children: t`團隊每天的任務（Task）：邊做邊調整，這部分用看板（Kanban）或衝刺（Sprint）` },
          { key: 'common', icon: 'success', children: t`大多數接案與內部專案其實都是這樣，只是沒有人叫它混合式（Hybrid）` },
        ]}
      />
      <p><Trans>
        先看過 <Link to={learnChapterPath('waterfall')}>階段式</Link>、<Link to={learnChapterPath('kanban')}>看板</Link> 或{' '}
        <Link to={learnChapterPath('scrum')}>Scrum</Link> 會比較好懂；還沒決定用哪種，看 <Link to={learnChapterPath('choosing', 'compare')}>怎麼選一種方式</Link>。
      </Trans></p>
    </LearnSection>
  );
}

function Layers() {
  const { t } = useLingui();
  return (
    <LearnSection id="layers" title={t`2. 兩層：外層管承諾，內層管做事`} level="basic">
      <LayersFigure />
      <p><Trans>外層用階段與里程碑管承諾與驗收；內層的任務用看板或衝刺做。外層少變動，內層每天變動，兩層不互相干擾。</Trans></p>
      <KumiTip>
        <p><Trans>
          外層用規劃頁的「里程碑」，需求走「交付流程」；內層是需求底下的任務，在看板上拖。要用衝刺的團隊，把週期當衝刺（見{' '}
          <Link to={learnChapterPath('scrum')}>Scrum</Link>）。
        </Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Agency() {
  const { t } = useLingui();
  return (
    <LearnSection id="agency" title={t`3. 接案團隊的做法`} level="advanced">
      <StepFlow
        label={t`接案專案從報價到上線之後`}
        steps={[
          { key: 'quote', icon: 'fileDocument', title: t`報價與需求確認`, detail: t`階段式：先談清楚才動工` },
          { key: 'dev', icon: 'board', title: t`開發中的任務`, detail: t`看板：每天拖卡片（Card）` },
          { key: 'accept', icon: 'check', title: t`客戶驗收`, detail: t`關卡（Gate）：專案經理角色轉過去，客戶確認` },
          { key: 'ops', icon: 'calendar', title: t`上線後進客戶維運`, detail: t`每個月一個週期` },
        ]}
      />
      <KumiTip>
        <IconList
          label={t`接案專案模板裡的兩套流程`}
          items={[
            { key: 'delivery', icon: 'stateInProgress', children: t`「交付流程」給需求與需求變更單：需求確認、報價、設計、開發、內部驗收、客戶驗收、結案，限制轉換` },
            { key: 'task', icon: 'board', children: t`「任務流程」給任務與子任務（Subtask）：待辦、進行中、內部驗收、等客戶、待上線、完成，另有暫停與取消，不限制轉換（任務常常跳步）` },
            { key: 'maintenance', icon: 'projects', children: t`「客戶維運」模板：所有客戶的修改、問題、資安、例行工作放同一個專案，每個月一個週期` },
          ]}
        />
      </KumiTip>
    </LearnSection>
  );
}

function Waiting() {
  const { t } = useLingui();
  return (
    <LearnSection id="waiting" title={t`4. 等客戶、等別人`} level="advanced">
      <WaitingMock />
      <p><Trans>卡片不要停在「進行中」假裝在做。改成「等客戶」這類的狀態，看板與專案總覽才看得出是誰在等誰。</Trans></p>
      <KumiTip>
        <p><Trans>
          接案專案的任務流程有「等客戶」這個狀態，客戶維運也有，客戶維運另有一個「等客戶」的檢視。客戶回覆後，把卡片拖回「進行中」。
        </Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Start() {
  const { t } = useLingui();
  return (
    <LearnSection id="start" title={t`5. 陷阱與怎麼開始`} level="advanced">
      <IconList
        label={t`常見的陷阱`}
        items={[
          { key: 'two', icon: 'warning', children: t`兩套流程各說各話：外層說「開發中」，內層全是「待辦」。約定外層的階段由誰、依據什麼轉換` },
          { key: 'dates', icon: 'calendar', children: t`里程碑變成只是日期：要看項目完成幾個，沒人看就沒意義` },
        ]}
      />
      <StepFlow
        label={t`怎麼開始`}
        steps={[
          { key: 'now', icon: 'myWork', title: t`照現在的做法開始`, detail: t`不用一次改完` },
          { key: 'add', icon: 'add', title: t`加一兩條規則`, detail: t`例如「驗收前一定要有驗收日」` },
          { key: 'review', icon: 'check', title: t`用幾週後檢討`, detail: t`有用就留，沒用就拿掉` },
        ]}
      />
    </LearnSection>
  );
}

function HandsOn() {
  const { t } = useLingui();
  return (
    <LearnSection id="hands-on" title={t`6. 在 Kumi 裡動手做`} level="kumi">
      <StepFlow
        label={t`用接案專案走一遍`}
        steps={[
          { key: 'create', icon: 'add', title: t`開「接案專案」`, detail: t`專案清單按「新增專案」，勾「附上範例項目」` },
          {
            key: 'milestones',
            icon: 'calendar',
            title: t`規劃頁設里程碑`,
            detail: (
              <Trans>
                按 <UiButton icon="add">新增里程碑</UiButton>
              </Trans>
            ),
          },
          { key: 'role', icon: 'members', title: t`成員頁設專案經理`, detail: t`負責驗收的人設成「專案經理」角色` },
          { key: 'tasks', icon: 'subItem', title: t`需求走交付流程`, detail: t`下面開任務，每天看看板` },
          { key: 'close', icon: 'stateDone', title: t`驗收、結案`, detail: t`專案經理填客戶驗收日` },
        ]}
      />
      <HelpNote><Trans>
        上線後客戶再要改的，進「客戶維運」專案，依客戶篩選（那裡的「客戶」是一個欄位；接案專案的「客戶」是成員的角色）。只有組織的擁有者與管理員看得到「新增專案」。
      </Trans></HelpNote>
      <HelpNote><Trans>客戶角色看得到這個專案的所有項目，包含內部任務，內部的討論不要寫在客戶看得到的地方。</Trans></HelpNote>
      <IconList
        label={t`可以直接對 AI 助理說`}
        items={[
          { key: 'ask-1', icon: 'quote', children: t`「這個需求底下幫我開三個任務：切版、表單、測試」` },
          { key: 'ask-2', icon: 'quote', children: t`「目前有哪些項目在等客戶？」` },
          { key: 'ask-3', icon: 'quote', children: t`「把 WEB-12 改成等客戶，留言說已寄出確認信」` },
        ]}
      />
      <HelpNote><Trans>需要組織先開 AI；助理只提出建議，按「套用」才會改。</Trans></HelpNote>
    </LearnSection>
  );
}

function Mistakes() {
  const { t } = useLingui();
  return (
    <LearnSection id="mistakes" title={t`7. 常見的錯誤`} level="advanced">
      <FaqItem question={t`兩套流程各用各的名字，沒有人搞得清楚。`}><Trans>
        接案專案的兩套流程用同樣的「內部驗收」名稱，外層與內層看起來才接得上。自己加狀態時也這樣做。
      </Trans></FaqItem>
      <FaqItem question={t`全部都放進交付流程，每個小修改都要經過關卡。`}><Trans>
        關卡只放在需求這一層，任務用不限制轉換的流程，才不會每次小修改都多點幾下。
      </Trans></FaqItem>
      <FaqItem question={t`客戶沒回覆，卡片一直停在進行中。`}><Trans>
        改成「等客戶」並留言提及對方，總覽的狀態橫條分得出誰在等誰；超過 14 天沒更新的照樣算進「停滯」。
      </Trans></FaqItem>
      <FaqItem question={t`想要項目之間的相依關係（Dependency）。`}><Trans>
        Kumi 沒有。用上下層表示從屬，說明裡寫「等 WEB-12 完成才能開始」，並用里程碑表示交付點。
      </Trans></FaqItem>
    </LearnSection>
  );
}

function ReferencesSection() {
  const { t } = useLingui();
  return (
    <LearnSection id="references" title={t`延伸閱讀`}>
      <References items={HYBRID_REFERENCES} />
    </LearnSection>
  );
}

/** 學習中心「混合式」：外層階段與里程碑、內層看板，接案團隊怎麼搭，以及等客戶的處理。 */
export function Hybrid() {
  return (
    <>
      <HelpLead><Trans>適合要對客戶承諾、做起來又常變的案子。約 8 分鐘，讀完知道怎麼分兩層、接案團隊怎麼搭，以及怎麼處理等客戶。</Trans></HelpLead>
      <WhatIs />
      <Layers />
      <Agency />
      <Waiting />
      <Start />
      <HandsOn />
      <Mistakes />
      <ReferencesSection />
    </>
  );
}
