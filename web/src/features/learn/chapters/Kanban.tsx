import { Link } from 'react-router';
import { HelpLead, HelpNote } from '../../help/HelpParts';
import { FaqItem, IconList, StepFlow, Tiles, UiButton } from '../../help/HelpVisuals';
import { CompareTable, KumiTip, LearnSection, References } from '../LearnParts';
import { learnChapterPath } from '../learnChapters';
import { BoardMock, WipMock } from './kanban/KanbanFigures';
import { KANBAN_REFERENCES } from './kanban/references';

/*
 * 看板章。寫到的按鈕、頁面、模板、狀態名稱都對過程式與 Templates/*.blueprint.yaml；
 * Kumi 沒有 WIP 上限的功能，所以只講團隊約定加自己在看板上數。
 */

function BoardIdea() {
  return (
    <LearnSection id="board" title="1. 看板（Kanban Board）長什麼樣" level="basic" isContentStart>
      <BoardMock />
      <p>看板把工作畫成一排欄，每一欄是流程的一個狀態；卡片從左往右走，走到最右邊就是做完了。看一眼就知道誰卡在哪裡。</p>
      <KumiTip>
        專案頁的 <UiButton icon="board">看板</UiButton> 版面就是這樣：依狀態分欄，卡片拖到下一欄，狀態跟著換。
      </KumiTip>
    </LearnSection>
  );
}

function Pull() {
  return (
    <LearnSection id="pull" title="2. 拉式（Pull System）：做完一件，再拉下一件" level="basic">
      <StepFlow
        label="拉式的做法"
        steps={[
          { key: 'finish', icon: 'check', title: '手上的做完', detail: '先收尾，不急著開新的' },
          { key: 'look', icon: 'board', title: '看待辦（Backlog）裡優先度最高的', detail: '最急的先拉，不挑順手的' },
          { key: 'pull', icon: 'move', title: '自己拉過來', detail: '有空才拉，不是被塞一堆' },
        ]}
      />
      <p>推式（Push System）是上面一次指派一堆，拉式是你有空了再自己拉。工作量跟著你的實際速度走，不會越堆越多。</p>
      <KumiTip>
        Kumi 看板的欄裡照編號排，不能手動排順序。急不急用項目的「優先度」表示：在表格版面依優先度排序或篩選，找到最高的，再回看板拉。拉的時候把卡片的「負責人」設成自己，再拖到「進行中」。
      </KumiTip>
    </LearnSection>
  );
}

function Wip() {
  return (
    <LearnSection id="wip" title="3. 限制同時進行的工作（Work in Progress，WIP）" level="basic">
      <WipMock />
      <p>
        同時進行的工作越多，每一件拖得越久，切換來切換去也很耗神。幫「進行中」訂一個上限（WIP Limit），滿了就不再開新的，先把卡住的做完。
      </p>
      <KumiTip>
        Kumi 沒有 WIP 上限的功能，用團隊約定代替：例如「進行中一個人最多兩張，全隊不超過 6 張」，寫在專案的「資訊」頁（專案管理者才能編輯，看得到專案的人都能讀）。每天看板上自己數「進行中」那一欄有幾張，超過就先幫忙把卡住的做完，不開新的。
      </KumiTip>
    </LearnSection>
  );
}

function Flow() {
  return (
    <LearnSection id="flow" title="4. 流動（Flow）與週期時間（Cycle Time）" level="advanced">
      <StepFlow
        label="一張卡片的週期時間"
        steps={[
          { key: 'start', icon: 'stateNotStarted', title: '開始做', detail: '從這裡起算' },
          { key: 'work', icon: 'stateInProgress', title: '進行中、審查、等人', detail: '花時間的地方都在這段' },
          { key: 'done', icon: 'stateDone', title: '完成', detail: '到這裡停止' },
        ]}
      />
      <p>週期時間是一張卡從開始到完成花多久。Kumi 不會算週期時間，也沒有記完成的時間。</p>
      <p>看哪一欄的卡片擠成一團，就是看瓶頸（Bottleneck）：那裡是卡住的地方。</p>
      <KumiTip>
        直接看看板上哪一欄卡片最多、最舊。<Link to="/overview">專案總覽</Link>的「停滯」是另一件事：算 14 天沒更新的項目，點數字就看得到清單。
      </KumiTip>
    </LearnSection>
  );
}

function Fit() {
  return (
    <LearnSection id="fit" title="5. 什麼時候適合看板" level="advanced">
      <Tiles
        label="適合看板的情境"
        tiles={[
          { key: 'ops', icon: 'settings', title: '維運與支援', hint: '事情隨時進來，沒辦法排計畫' },
          { key: 'priority', icon: 'arrowUp', title: '優先順序常變', hint: '今天最急的明天就換了' },
          { key: 'small', icon: 'members', title: '小團隊', hint: '不想開一堆會議' },
        ]}
      />
      <p>
        看板和 <Link to={learnChapterPath('scrum')}>Scrum</Link> 的差別：看板隨時可以加新工作、沒有固定的節奏；Scrum 把時間切成固定長度，期間不隨便加新工作。不確定怎麼選，看
        <Link to={learnChapterPath('choosing', 'compare')}>怎麼選一種方式的比較表</Link>。
      </p>
    </LearnSection>
  );
}

function Templates() {
  return (
    <LearnSection id="templates" title="6. Kumi 的看板模板" level="kumi">
      <CompareTable
        caption="三個適合看板的模板"
        columns={['模板', '流程（狀態）', '轉換']}
        rows={[
          { key: 'simple', cells: ['簡單任務看板', '待辦 → 進行中 → 完成', '不限制，想拖到哪一欄都行'] },
          {
            key: 'maintenance',
            cells: ['客戶維運', '待辦、進行中、內部驗收、等客戶、待上線、完成，另有暫停、取消', '不限制；「等客戶」欄把卡在客戶手上的獨立出來'],
          },
          {
            key: 'bug',
            cells: ['缺陷追蹤', '新回報 → 已確認 → 修正中 → 待驗證 → 已關閉，另有不處理', '有限制：驗證沒過退回修正中，不能直接跳到已關閉'],
          },
        ]}
      />
      <IconList
        label="拖不動的時候"
        items={[
          { key: 'nopath', icon: 'lock', children: '流程沒有這條路：卡片回到原欄，要先經過別的狀態' },
          { key: 'role', icon: 'members', children: '限定角色：換有那個角色的人來做' },
          { key: 'fill', icon: 'edit', children: '要先填欄位：會跳出補填的對話框，填完才會移過去' },
          { key: 'move', icon: 'move', children: '鍵盤與螢幕閱讀器用卡片上的「移到…」，同樣照流程的限制' },
        ]}
      />
    </LearnSection>
  );
}

function HandsOn() {
  return (
    <LearnSection id="hands-on" title="7. 在 Kumi 裡動手做" level="kumi">
      <StepFlow
        label="從開專案到每天看板"
        steps={[
          { key: 'create', icon: 'add', title: '新增專案', detail: '模板選「簡單任務看板」' },
          { key: 'board', icon: 'board', title: '切到看板版面', detail: '把工作寫成項目' },
          { key: 'view', icon: 'filter', title: '存一個自己的看板', detail: '負責人選「我」，另存成檢視' },
          { key: 'daily', icon: 'check', title: '每天站在看板前', detail: '從右邊看起' },
        ]}
      />
      <IconList
        label="每天看板的做法"
        items={[
          { key: 'right', icon: 'stateDone', children: '先看最右邊快完成的：有沒有能收尾的，先收' },
          { key: 'stuck', icon: 'warning', children: '再看卡住的：誰在等誰，需要誰幫忙' },
          { key: 'pull', icon: 'move', children: '最後才從待辦拉新的，而且「進行中」不超過約定的數字' },
        ]}
      />
      <IconList
        label="可以直接對 AI 助理說的話"
        items={[
          { key: 'stuck', icon: 'quote', children: '「列出我進行中的項目」' },
          { key: 'move', icon: 'quote', children: '「把 WEB-12 移到完成，留言說已上線」' },
          { key: 'count', icon: 'quote', children: '「我現在進行中有幾張？」' },
        ]}
      />
      <HelpNote>需要組織先開 AI；助理只提出建議，按「套用」才會改。</HelpNote>
    </LearnSection>
  );
}

function Mistakes() {
  return (
    <LearnSection id="mistakes" title="8. 常見的錯誤" level="advanced">
      <FaqItem question="進行中的卡片越堆越多。">沒有上限就會這樣。先和團隊約定一個數字，超過就停下來幫忙收尾，不開新的。</FaqItem>
      <FaqItem question="卡片躺在某一欄很久，沒人處理。">到專案總覽看「停滯」，把卡住的原因寫在留言或說明裡；等別人的，就留言提及對方。</FaqItem>
      <FaqItem question="看板上什麼都放，優先順序分不出來。">用優先度標出最急的，並定期整理；真的不重要的就取消或刪掉，不要一直放著。</FaqItem>
      <FaqItem question="只看看板、不管有沒有完成。">卡片拖到完成才算數。定義好「完成」是什麼（例如已上線、對方確認），不要做完一半就拖過去。</FaqItem>
    </LearnSection>
  );
}

function ReferencesSection() {
  return (
    <LearnSection id="references" title="延伸閱讀">
      <References items={KANBAN_REFERENCES} />
    </LearnSection>
  );
}

/** 學習中心「看板（Kanban）」：看板長什麼樣、拉式、WIP、流動，以及在 Kumi 裡的做法。 */
export function Kanban() {
  return (
    <>
      <HelpLead>想用最簡單的方式管工作、不想開一堆會議？讀完這一章會知道看板（Kanban）怎麼運作，大約 8 分鐘。</HelpLead>
      <BoardIdea />
      <Pull />
      <Wip />
      <Flow />
      <Fit />
      <Templates />
      <HandsOn />
      <Mistakes />
      <ReferencesSection />
    </>
  );
}
