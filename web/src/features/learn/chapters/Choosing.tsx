import { Link } from 'react-router';
import { HelpLead, HelpNote } from '../../help/HelpParts';
import { FaqItem, IconList, StepFlow, Tiles, UiButton } from '../../help/HelpVisuals';
import { CompareTable, KumiTip, LearnSection, References } from '../LearnParts';
import { learnChapterPath } from '../learnChapters';
import { DecisionFigure } from './choosing/ChoosingFigures';
import { CHOOSING_REFERENCES } from './choosing/references';
import { Trans, useLingui } from '@lingui/react/macro';

/*
 * 怎麼選一種方式：學習中心打開時的第一章，給完全沒學過專案管理的人。
 * 寫到的模板、按鈕、頁面名稱要和畫面、blueprint 一致（CLAUDE.md）。
 */

function WhatIsManaged() {
  const { t } = useLingui();
  return (
    <LearnSection id="what" title={t`1. 專案管理（Project Management）在管什麼`} level="basic" isContentStart>
      <Tiles
        label={t`專案管理要取捨的四件事`}
        tiles={[
          { key: 'scope', icon: 'fileDocument', title: t`範圍（Scope）`, hint: t`要做哪些事` },
          { key: 'time', icon: 'calendar', title: t`時間`, hint: t`什麼時候要好` },
          { key: 'people', icon: 'members', title: t`人`, hint: t`有誰、各有多少時間` },
          { key: 'quality', icon: 'check', title: t`品質（Quality）`, hint: t`做到什麼程度才算完成` },
        ]}
      />
      <p><Trans>這四件事互相牽動：想多做一點、又不想晚交，就得加人或降低品質。專案管理就是把這些取捨攤開來，讓大家看得見、一起決定。</Trans></p>
      <p><Trans>所謂的「方式」，是團隊約好怎麼分工、多久檢查一次、改變主意時怎麼處理。沒有哪一種永遠最好，只有適不適合手上的工作。</Trans></p>
    </LearnSection>
  );
}

function AgileSpirit() {
  const { t } = useLingui();
  return (
    <LearnSection id="agile" title={t`2. 敏捷（Agile）的精神與瀑布（Waterfall）`} level="basic">
      <IconList
        label={t`敏捷宣言的精神`}
        items={[
          { key: 'people', icon: 'people', children: t`人與互動，比流程與工具重要` },
          { key: 'working', icon: 'check', children: t`能用的成果，比厚厚的文件重要` },
          { key: 'customer', icon: 'mention', children: t`和客戶一起調整，比照合約逐條對照重要` },
          { key: 'change', icon: 'move', children: t`遇到變動就回應，比死守原計畫重要` },
        ]}
      />
      <p><Trans>宣言（Agile Manifesto）也承認每一條的後者（流程、文件、合約、計畫）有價值，只是遇到衝突時，每一條的前者更重要。</Trans></p>
      <HelpNote><Trans>瀑布是需求（Requirements）、設計（Design）、開發（Development）、測試（Testing）一個階段做完再做下一個。它和敏捷不是對立的兩派：蓋房子不能邊蓋邊改地基，軟體卻常常要邊做邊調。很多團隊兩種都用，見下面的「混合式」。</Trans></HelpNote>
    </LearnSection>
  );
}

function Methods() {
  const { t } = useLingui();
  return (
    <LearnSection id="methods" title={t`3. 四種常見的方式`} level="basic">
      <Tiles
        label={t`四種常見的方式，點了看那一章`}
        tiles={[
          { key: 'kanban', icon: 'board', title: t`看板（Kanban）`, hint: t`工作排在欄（Column）裡流動（Flow），隨時有一件做一件`, to: learnChapterPath('kanban') },
          { key: 'scrum', icon: 'calendar', title: 'Scrum', hint: t`固定一兩週一批，批末檢視成果`, to: learnChapterPath('scrum') },
          { key: 'waterfall', icon: 'timeline', title: t`階段式（Phase-Gate）`, hint: t`一個階段結束、通過關卡（Gate）才往下`, to: learnChapterPath('waterfall') },
          { key: 'hybrid', icon: 'overview', title: t`混合式（Hybrid）`, hint: t`大方向分階段，階段裡用週期推進`, to: learnChapterPath('hybrid') },
        ]}
      />
      <p><Trans>
        不管選哪一種，都要把大目標拆成做得完的小塊、指定負責人（Owner）、排好先後，這些基本功在<Link to={learnChapterPath('breakdown')}>拆工作與排優先</Link>。
      </Trans></p>
    </LearnSection>
  );
}

function Compare() {
  const { t } = useLingui();
  return (
    <LearnSection id="compare" title={t`4. 並排比較`} level="advanced">
      <CompareTable
        caption={t`四種方式的比較`}
        columns={[t`比較項目`, t`看板`, 'Scrum', t`階段式`, t`混合式`]}
        rows={[
          { key: 'rhythm', cells: [t`節奏`, t`沒有固定週期，持續流動`, t`固定的週期，通常一到兩週`, t`一個階段接一個階段`, t`階段之間有關卡，階段裡用週期`] },
          { key: 'scope', cells: [t`範圍什麼時候定`, t`隨時可以加，排進待辦（Backlog）就好`, t`每個週期開始時定，不加會危及目標的工作`, t`一開始就定好，改要走變更（Change Request）`, t`大範圍先定，細節每個週期再定`] },
          { key: 'fit', cells: [t`適合的工作`, t`維運、雜事、需求隨時進來的團隊`, t`要持續做出新功能的產品團隊`, t`範圍明確、要簽核的案子`, t`合約與關卡固定、內容會調整的案子`] },
          { key: 'meetings', cells: [t`要開的會`, t`每日站會（Daily Stand-up）、定期回顧（Retrospective），都可選`, t`衝刺規劃（Sprint Planning）、每日站會（Daily Scrum）、衝刺審查（Sprint Review）、衝刺回顧（Sprint Retrospective）`, t`階段結束的審查會`, t`階段審查加每個週期的規劃與回顧`] },
          { key: 'template', cells: [t`在 Kumi 用哪個模板`, t`簡單任務看板`, t`Scrum 衝刺`, t`需求管理、接案專案`, t`接案專案，再依需要加週期`] },
        ]}
      />
      <KumiTip>
        <p><Trans>
          模板只是起點：開了專案之後，類型、狀態、欄位都能在專案的「設定」裡改；改動先預覽、送成變更集，有權限的人套用才生效。想混著用，就挑最接近的模板再調。
        </Trans></p>
      </KumiTip>
    </LearnSection>
  );
}

function Questions() {
  const { t } = useLingui();
  return (
    <LearnSection id="questions" title={t`5. 用三個問題判斷`} level="advanced">
      <DecisionFigure />
      <p><Trans>三題的答案常常指向不同的方向，那就是混合式的地方。實在判斷不了，先從看板開始：它最簡單，之後想加固定週期或關卡，直接在同一個專案裡加。</Trans></p>
    </LearnSection>
  );
}

function TemplatePicker() {
  const { t } = useLingui();
  return (
    <LearnSection id="templates" title={t`6. 你的工作像什麼，就用哪個模板`} level="kumi">
      <IconList
        label={t`十三個模板與適合的工作`}
        items={[
          { key: 'simple', icon: 'board', children: t`日常待辦、小團隊追蹤事情：簡單任務看板` },
          { key: 'scrum', icon: 'calendar', children: t`產品開發，每兩週一批：Scrum 衝刺` },
          { key: 'agency', icon: 'timeline', children: t`從需求到結案的接案：接案專案` },
          { key: 'requirements', icon: 'fileDocument', children: t`訪談、寫需求、等客戶確認：需求管理` },
          { key: 'maintenance', icon: 'settings', children: t`多個客戶的修改與例行維護：客戶維運` },
          { key: 'incident', icon: 'warning', children: t`事故處理與檢討：維運與事故` },
          { key: 'bug', icon: 'error', children: t`回報、確認、修正、驗證缺陷：缺陷追蹤` },
          { key: 'release', icon: 'check', children: t`上線前逐項確認：發行與上線檢查` },
          { key: 'roadmap', icon: 'overview', children: t`目標、計畫、功能的大方向：產品路線圖` },
          { key: 'design', icon: 'edit', children: t`設計從探索到交付開發：設計專案` },
          { key: 'content', icon: 'mail', children: t`內容排檔期、審稿、發布：行銷活動與內容行事曆` },
          { key: 'meeting', icon: 'mention', children: t`會議留下決議與待辦：會議與決議追蹤` },
          { key: 'blank', icon: 'add', children: t`都不像、想從零開始：空白專案（只有任務與三個狀態，要什麼再加）` },
        ]}
      />
      <p><Trans>
        各模板的類型與狀態，在<Link to="/projects">專案</Link>頁的「新增專案」對話框，「起點」選「模板」就看得到。已經有藍圖檔、或想照既有的專案開，「起點」改選「藍圖檔」或「複製專案」。第一次用，建議勾 <UiButton>附上範例項目</UiButton> 先看看長什麼樣。
      </Trans></p>
    </LearnSection>
  );
}

function HandsOn() {
  const { t } = useLingui();
  return (
    <LearnSection id="hands-on" title={t`7. 在 Kumi 裡動手做`} level="kumi">
      <StepFlow
        label={t`用 Kumi 試一種方式`}
        steps={[
          {
            key: 'new',
            icon: 'add',
            title: t`新增專案`,
            detail: (
              <Trans>
                <Link to="/projects">專案</Link>頁按 <UiButton>新增專案</UiButton>
              </Trans>
            ),
          },
          { key: 'template', icon: 'projects', title: t`起點選「模板」`, detail: t`依上一節挑最接近的` },
          { key: 'examples', icon: 'fileDocument', title: t`勾「附上範例項目」`, detail: t`先看範例長什麼樣，不要就刪掉` },
          { key: 'try', icon: 'board', title: t`用看板拖一拖`, detail: t`感覺合不合手，再調整設定` },
        ]}
      />
      <IconList
        label={t`可以對 AI 助理說的話`}
        items={[
          { key: 'pick', icon: 'quote', children: t`「我們是五個人的網站接案團隊，客戶會分階段驗收，你建議用哪個模板？」` },
          { key: 'adjust', icon: 'quote', children: t`「想在這個專案加上每兩週一個週期，要怎麼設？」` },
        ]}
      />
      <HelpNote><Trans>需要組織先開 AI；助理只提出建議，按「套用」（新增項目是「建立」或「全部建立」）才會改。</Trans></HelpNote>
      <HelpNote><Trans>
        各方式的做法：<Link to={learnChapterPath('kanban')}>看板</Link>、<Link to={learnChapterPath('scrum')}>Scrum</Link>、
        <Link to={learnChapterPath('waterfall')}>階段式</Link>、<Link to={learnChapterPath('hybrid')}>混合式</Link>。
        下一章：<Link to={learnChapterPath('breakdown')}>拆工作與排優先</Link>。
      </Trans></HelpNote>
    </LearnSection>
  );
}

function Mistakes() {
  const { t } = useLingui();
  return (
    <LearnSection id="mistakes" title={t`8. 常見的錯誤`} level="advanced">
      <FaqItem question={t`照著 Scrum 的名詞做，卻沒有真的固定週期、也不檢視成果。`}><Trans>
        只借了名詞就不算 Scrum。做不到固定週期的團隊，用看板反而更誠實。
      </Trans></FaqItem>
      <FaqItem question={t`覺得敏捷就是不用寫文件、不用計畫。`}><Trans>
        宣言只是說能用的成果比文件重要。需要交接與簽核的文件還是要寫，計畫也要有，只是準備好隨時調整。
      </Trans></FaqItem>
      <FaqItem question={t`一開始就挑最複雜的方式。`}><Trans>
        方式越重，團隊要記的規則越多。先用最簡單的，碰到具體的痛點（例如老是插單）再加規則。
      </Trans></FaqItem>
      <FaqItem question={t`選了之後就不改。`}><Trans>
        專案進行中需求、人力都會變。每隔一段時間回頭看看目前的方式還順不順，不順就調。
      </Trans></FaqItem>
    </LearnSection>
  );
}

function Further() {
  const { t } = useLingui();
  return (
    <LearnSection id="references" title={t`延伸閱讀`}>
      <References items={CHOOSING_REFERENCES} />
    </LearnSection>
  );
}

/** 學習中心「怎麼選一種方式」：先講專案管理在管什麼，再比較四種常見的方式，最後用三個問題幫人選。 */
export function Choosing() {
  return (
    <>
      <HelpLead><Trans>完全沒學過專案管理也能讀。大約十分鐘，讀完你會知道四種常見的做法差在哪裡，以及自己的工作適合哪一種。</Trans></HelpLead>
      <WhatIsManaged />
      <AgileSpirit />
      <Methods />
      <Compare />
      <Questions />
      <TemplatePicker />
      <HandsOn />
      <Mistakes />
      <Further />
    </>
  );
}
