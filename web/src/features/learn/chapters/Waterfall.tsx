import { Link } from 'react-router';
import { HelpLead, HelpNote } from '../../help/HelpParts';
import { FaqItem, IconList, StepFlow, UiButton } from '../../help/HelpVisuals';
import { learnChapterPath } from '../learnChapters';
import { KumiTip, LearnSection, References } from '../LearnParts';
import { WATERFALL_REFERENCES } from './waterfall/references';
import { MilestoneMock, PhaseStairs } from './waterfall/WaterfallFigures';

/*
 * 階段式（瀑布）：每一節先放圖，文字只留一兩行。接案專案、需求管理、發行與上線檢查的狀態與欄位名稱
 * 照 src/Modules/PmTool.Work/Templates/*.blueprint.yaml；改了模板，這裡一起改。
 */

function WhatIs() {
  return (
    <LearnSection id="what" title="1. 一段做完才往下" level="basic" isContentStart>
      <PhaseStairs />
      <IconList
        label="什麼時候適合階段式"
        items={[
          { key: 'fit', icon: 'check', children: '範圍與合約一開始就定得下來：外包案、有驗收條款的案子' },
          { key: 'rules', icon: 'lock', children: '法規或硬體：做錯了回頭很貴，要先確認再往下' },
          { key: 'unfit', icon: 'warning', children: '需求一直在變、要邊做邊試：不適合階段式（Phase-Gate）' },
        ]}
      />
      <p>
        不適合的情況請看 <Link to={learnChapterPath('kanban')}>看板</Link>（Kanban）或 <Link to={learnChapterPath('scrum')}>Scrum</Link>；
        兩邊都要一點的看 <Link to={learnChapterPath('hybrid')}>混合式</Link>（Hybrid）。
      </p>
    </LearnSection>
  );
}

function Phases() {
  return (
    <LearnSection id="phases" title="2. 六個階段" level="basic">
      <StepFlow
        label="前半：把要做什麼定下來"
        steps={[
          { key: 'req', icon: 'fileDocument', title: '需求（Requirements）', detail: '寫下要做什麼、做到什麼算完成' },
          { key: 'design', icon: 'edit', title: '設計（Design）', detail: '決定怎麼做，畫出結構與畫面' },
          { key: 'dev', icon: 'table', title: '開發（Development）', detail: '照設計做出來' },
        ]}
      />
      <StepFlow
        label="後半：確認做對了再交出去"
        steps={[
          { key: 'test', icon: 'check', title: '測試（Testing）', detail: '自己人先檢查，找出缺陷' },
          { key: 'accept', icon: 'members', title: '驗收（Acceptance）', detail: '客戶或需求方確認' },
          { key: 'close', icon: 'stateDone', title: '結案（Closure）', detail: '交付、收尾、記下學到的' },
        ]}
      />
      <KumiTip>
        <p>
          內建的「接案專案」模板，需求走的「交付流程」就是這幾段：需求確認、報價、設計、開發、內部驗收（也就是測試）、客戶驗收、結案。
        </p>
      </KumiTip>
    </LearnSection>
  );
}

function Gates() {
  return (
    <LearnSection id="gates" title="3. 關卡：往下走之前誰來確認" level="advanced">
      <StepFlow
        label="一個關卡要說清楚的三件事"
        steps={[
          { key: 'who', icon: 'account', title: '誰確認', detail: '指定一個人或一個角色' },
          { key: 'what', icon: 'check', title: '確認什麼', detail: '寫成可以檢查的條件' },
          { key: 'then', icon: 'chevronRight', title: '過了才往下', detail: '沒過就退回上一段' },
        ]}
      />
      <KumiTip>
        <IconList
          label="接案專案的關卡"
          items={[
            { key: 'order', icon: 'stateInProgress', children: '一段一段走：需求確認 → 報價 → 設計 → 開發 → 內部驗收，不能跳' },
            { key: 'back', icon: 'restore', children: '內部驗收與客戶驗收沒過，可以退回「開發」' },
            { key: 'pm', icon: 'lock', children: '轉到「客戶驗收」與「結案」，只有專案成員裡的「專案經理」角色能做，組織管理員也一樣；先到專案的「成員」把負責驗收的人設成這個角色' },
            { key: 'date', icon: 'calendar', children: '轉到「結案」之前，要先填「客戶驗收日」' },
          ]}
        />
        <p>需求管理模板的一關：轉到「已確認」前要先寫「驗收條件」。想改關卡，到專案的「設定」改轉換，送成變更集，核准才生效。</p>
      </KumiTip>
    </LearnSection>
  );
}

function Milestones() {
  return (
    <LearnSection id="milestones" title="4. 里程碑：有到期日的目標" level="advanced">
      <MilestoneMock />
      <StepFlow
        label="在 Kumi 設里程碑"
        steps={[
          { key: 'planning', icon: 'calendar', title: '專案的「規劃」頁', detail: '週期與里程碑都在這裡' },
          {
            key: 'add',
            icon: 'add',
            title: (
              <>
                按 <UiButton icon="add">新增里程碑</UiButton>
              </>
            ),
            detail: '填名稱與到期日',
          },
          { key: 'item', icon: 'subItem', title: '項目歸到里程碑', detail: '項目的「里程碑」欄位' },
        ]}
      />
      <HelpNote>通常每個階段結束或每次交付客戶，設一個里程碑：「設計定稿」「首版上線」。</HelpNote>
    </LearnSection>
  );
}

function Schedule() {
  return (
    <LearnSection id="schedule" title="5. 拆工作與排時程（Schedule）" level="advanced">
      <IconList
        label="工作分解結構與時程"
        items={[
          {
            key: 'wbs',
            icon: 'subItem',
            children: (
              <>
                工作分解結構（Work Breakdown Structure，WBS）：把交付物一層層拆到做得完的小塊，做法看 <Link to={learnChapterPath('breakdown', 'levels')}>拆工作與排優先</Link>
              </>
            ),
          },
          { key: 'dates', icon: 'calendar', children: '每個項目填開始日與到期日，時程就有了' },
          { key: 'timeline', icon: 'timeline', children: '甘特圖（Gantt Chart）的用途：看每件事從哪天到哪天，Kumi 用專案的「時間軸」版面看' },
        ]}
      />
      <KumiTip>
        <p>
          Kumi 的項目之間<strong>沒有相依關係（Dependency），也沒有關鍵路徑（Critical Path）</strong>。用這幾個做法代替：
        </p>
        <IconList
          label="沒有相依關係時的替代做法"
          items={[
            { key: 'bar', icon: 'timeline', children: '時間軸版面看每個項目的開始到到期，順序一眼可見' },
            { key: 'parent', icon: 'subItem', children: '從屬用上下層：需求底下開任務，任務底下開子任務' },
            { key: 'milestone', icon: 'calendar', children: '交付點用里程碑，看歸進去的項目完成幾個' },
            { key: 'text', icon: 'edit', children: '說明裡寫清楚：「等 WEB-12 完成才能開始」' },
          ]}
        />
      </KumiTip>
    </LearnSection>
  );
}

function Changes() {
  return (
    <LearnSection id="changes" title="6. 範圍變了怎麼辦" level="advanced">
      <StepFlow
        label="變更單的流程"
        steps={[
          { key: 'raise', icon: 'add', title: '提變更單（Change Request）', detail: '寫下要改什麼，不直接改原需求' },
          { key: 'assess', icon: 'info', title: '評估', detail: '影響多大、要加多少錢與時間' },
          { key: 'decide', icon: 'check', title: '核准才做', detail: '客戶同意，排進時程' },
        ]}
      />
      <KumiTip>
        <p>
          接案專案有「需求變更單」類型，走和需求一樣的交付流程，多了「變更原因」與「影響程度」（低、中、高）兩個欄位，也有「報價金額」，任務一樣掛在它底下。原本的需求不動，範圍變了多少一清二楚。
        </p>
      </KumiTip>
    </LearnSection>
  );
}

function HandsOn() {
  return (
    <LearnSection id="hands-on" title="7. 在 Kumi 裡動手做" level="kumi">
      <StepFlow
        label="用接案專案走一遍"
        steps={[
          { key: 'create', icon: 'add', title: '開「接案專案」', detail: '專案清單按「新增專案」，勾「附上範例項目」' },
          { key: 'milestones', icon: 'calendar', title: '規劃頁設里程碑', detail: '設計定稿、首版上線、驗收' },
          { key: 'role', icon: 'members', title: '成員頁設專案經理', detail: '把負責驗收的人設成「專案經理」角色' },
          { key: 'requirements', icon: 'fileDocument', title: '建需求、看時間軸', detail: '類型選「需求」，下面開任務' },
          { key: 'close', icon: 'stateDone', title: '驗收、結案', detail: '專案經理填客戶驗收日再結案' },
        ]}
      />
      <HelpNote>
        只有組織的擁有者與管理員看得到「新增專案」。客戶可以用「客戶」角色加入專案，能看、能留言；轉到客戶驗收與結案由專案經理做。
      </HelpNote>
      <HelpNote>客戶角色看得到這個專案的所有項目，包含內部任務，內部的討論不要寫在客戶看得到的地方。</HelpNote>
      <IconList
        label="可以直接對 AI 助理說"
        items={[
          { key: 'ask-1', icon: 'quote', children: '「幫我把網站改版拆成需求、設計、開發、測試、驗收，每個階段一個里程碑」' },
          { key: 'ask-2', icon: 'quote', children: '「客戶要加一個活動區塊，幫我開一張需求變更單，影響程度中」' },
          { key: 'ask-3', icon: 'quote', children: '「這個專案離下一個里程碑還差幾個項目？」' },
        ]}
      />
      <HelpNote>需要組織先開 AI；助理只提出建議，按「套用」（新增項目是「建立」或「全部建立」）才會改。</HelpNote>
      <HelpNote>
        其他模板也可以搭配：<strong>需求管理</strong>（先把需求訪談、寫好驗收條件再確認）、<strong>發行與上線檢查</strong>
        （上線前的檢查清單；系統不會擋「檢查沒做完就上線」，由人看「未確認的檢查」決定）。
      </HelpNote>
    </LearnSection>
  );
}

function Mistakes() {
  return (
    <LearnSection id="mistakes" title="8. 常見的錯誤" level="advanced">
      <FaqItem question="需求寫完就鎖死，後面全靠變更單。">
        這樣不是階段式，是把客戶擋在門外。變更單是記錄與議價的工具，客戶有疑問還是要談；談完的結果寫進變更單。
      </FaqItem>
      <FaqItem question="關卡只是個形式，每次都直接過。">
        關卡要寫成可以檢查的條件（驗收條件、驗收日），而且有人負責。沒有條件的關卡等於沒有關卡。
      </FaqItem>
      <FaqItem question="測試全留到最後才做。">
        缺陷越晚發現越貴。可以在開發階段就有內部驗收的小關卡，不要等全部做完才一次測。
      </FaqItem>
      <FaqItem question="里程碑只剩一個日期，沒有人看。">
        把項目歸進里程碑，在規劃頁看完成幾個；到期前一週還差很多，就該提早講。
      </FaqItem>
    </LearnSection>
  );
}

function ReferencesSection() {
  return (
    <LearnSection id="references" title="延伸閱讀">
      <References items={WATERFALL_REFERENCES} />
    </LearnSection>
  );
}

/** 學習中心「階段式（瀑布）」：階段、關卡、里程碑與變更單，對應到 Kumi 的接案專案。 */
export function Waterfall() {
  return (
    <>
      <HelpLead>適合範圍和合約一開始就定得下來的案子。約 10 分鐘，讀完知道階段（Phase）、關卡（Gate）、里程碑（Milestone）怎麼用，範圍（Scope）變了怎麼處理。</HelpLead>
      <WhatIs />
      <Phases />
      <Gates />
      <Milestones />
      <Schedule />
      <Changes />
      <HandsOn />
      <Mistakes />
      <ReferencesSection />
    </>
  );
}
