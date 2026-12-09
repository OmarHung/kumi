import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from 'react-router';
import { PRODUCT_NAME } from '../../../config/product';
import { HelpLead, HelpNote, HelpSection } from '../HelpParts';
import { FaqItem, IconList, StepFlow, Tiles, UiButton } from '../HelpVisuals';
import { ProjectBarMock, ProposalMock, ScreenMap } from './QuickStartFigures';

/*
 * 快速上手：每一節先放一張示意圖或步驟流程，文字只留一兩行（使用者 2026-11-28 要「少字、多圖」）。
 * 寫到的按鈕、頁面名稱要和畫面一致：改了畫面上的名稱或流程，這裡一起改（CLAUDE.md）。
 */

function SignIn() {
  const { t } = useLingui();
  return (
    <HelpSection id="sign-in" title={t`1. 登入`} isContentStart>
      <StepFlow
        label={t`第一次登入的步驟`}
        steps={[
          { key: 'get', icon: 'people', title: t`拿到帳號`, detail: t`管理員給你網址、Email 與初始密碼` },
          { key: 'sign-in', icon: 'account', title: t({ message: '登入', comment: '步驟名稱：登入帳號' }), detail: t`打開網址，輸入 Email 與密碼` },
          {
            key: 'password',
            icon: 'resetPassword',
            title: t`改密碼`,
            detail: (
              <Trans>
                <Link to="/account">設定 → 我的帳號</Link>，至少 10 個字元
              </Trans>
            ),
          },
        ]}
      />
      <HelpNote>
        <Trans>忘了密碼：請管理員在「人員」頁替你重設（{PRODUCT_NAME} 不寄重設密碼的信）。</Trans>
      </HelpNote>
      <HelpNote>
        <Trans>
          介面語言：<Link to="/account">設定 → 我的帳號</Link>的「語言」選了立刻換，不用重新整理；預設跟著瀏覽器。管理員可以在<Link to="/organization">設定 → 組織</Link>設定成員的預設語言（沒有自己選語言、瀏覽器的語言也不支援的人用它）。
        </Trans>
      </HelpNote>
    </HelpSection>
  );
}

function Layout() {
  const { t } = useLingui();
  return (
    <HelpSection id="layout" title={t`2. 認識畫面`}>
      <ScreenMap />
      <IconList
        label={t`不同螢幕的導覽`}
        items={[
          { key: 'tablet', icon: 'sidebar', children: t`平板：左邊一排圖示，按「專案」打開完整的側欄` },
          { key: 'phone', icon: 'more', children: t`手機：底部的分頁列（AI 助理也在這裡），其餘的在「更多」裡` },
        ]}
      />
    </HelpSection>
  );
}

function MyWork() {
  const { t } = useLingui();
  return (
    <HelpSection id="my-work" title={t`3. 看自己的工作：我的工作`}>
      <p>
        <Trans>
          <Link to="/my-work">我的工作</Link>：所有專案裡和你有關的項目，切換 <UiButton>我負責的</UiButton> 或 <UiButton>我建立的</UiButton>。
        </Trans>
      </p>
      <Tiles
        label={t`四種版面`}
        tiles={[
          { key: 'table', icon: 'table', title: t`表格`, hint: t`一列一個，排序、分組` },
          { key: 'board', icon: 'board', title: t`看板`, hint: t`依狀態分欄，拖曳改狀態` },
          { key: 'calendar', icon: 'calendar', title: t`行事曆`, hint: t`依到期日排在月曆上` },
          { key: 'timeline', icon: 'timeline', title: t`時間軸`, hint: t`開始日到到期日的長條` },
        ]}
      />
      <HelpNote>{t`點一個項目會在旁邊打開；篩選的條件記在網址裡，存成書籤下次直接是這個樣子。`}</HelpNote>
    </HelpSection>
  );
}

function Projects() {
  const { t } = useLingui();
  return (
    <HelpSection id="projects" title={t`4. 進入專案`}>
      <ProjectBarMock />
      <IconList
        label={t`專案頁上方的按鈕`}
        items={[
          { key: 'info', icon: 'info', children: t`資訊：專案的網址、環境、主機` },
          { key: 'planning', icon: 'calendar', children: t`規劃：週期與里程碑` },
          { key: 'members', icon: 'members', children: t`成員：誰在這個專案、什麼角色` },
          { key: 'more', icon: 'more', children: t`更多：已刪除的項目、匯入、重新命名、封存（依你的權限）` },
        ]}
      />
      <IconList
        label={t`開新專案與藍圖檔（組織的擁有者與管理員）`}
        items={[
          { key: 'start', icon: 'add', children: t`專案清單的「新增專案」：「起點」選模板（預設，第一個是空白專案）、藍圖檔或複製專案；選了藍圖檔或專案會先預覽，檔案有問題時逐條列出` },
          { key: 'export', icon: 'fileDocument', children: t`專案的「設定」右上角「藍圖檔」：「匯出 YAML」「匯出 JSON」，存下來的檔案可以拿去開新專案或匯進別的專案` },
          { key: 'import', icon: 'upload', children: t`同一個選單的「從藍圖檔匯入…」：送出一份變更集，預覽差異與影響、核准之後才套用（需要提出變更集的權限）` },
        ]}
      />
      <IconList
        label={t`看不到的時候`}
        items={[
          { key: 'missing', icon: 'lock', children: t`側欄沒有那個專案：請專案的管理員把你加成成員` },
          { key: 'own', icon: 'account', children: t`「執行者」只看得到自己負責或建立的項目` },
        ]}
      />
    </HelpSection>
  );
}

function Items() {
  const { t } = useLingui();
  return (
    <HelpSection id="items" title={t`5. 建立與修改項目`}>
      <StepFlow
        label={t`建立與修改項目的步驟`}
        steps={[
          { key: 'create', icon: 'add', title: t`輸入標題，按 Enter`, detail: t`表頭下的第一列；平板與手機按右下角的「新增項目」` },
          { key: 'fields', icon: 'edit', title: t`點欄位就改`, detail: t`狀態、負責人、到期日……不用另外存` },
          { key: 'move', icon: 'board', title: t`看板拖到下一欄`, detail: t`狀態跟著換` },
        ]}
      />
      <IconList
        label={t`其他常用的操作`}
        items={[
          {
            key: 'description',
            icon: 'fileDocument',
            children: (
              <Trans>
                說明：<UiButton icon="edit">編輯說明</UiButton> 寫完按 <UiButton>儲存</UiButton>，圖片直接貼上
              </Trans>
            ),
          },
          {
            key: 'nesting',
            icon: 'subItem',
            children: (
              <Trans>
                下層項目收起來：表格的 <UiButton icon="columns">顯示的欄位</UiButton> 勾「下層項目收在上層項目底下」，按標題右邊的箭頭展開
              </Trans>
            ),
          },
          { key: 'conflict', icon: 'warning', children: t`別人同時在改：會提示，不會悄悄蓋掉` },
          { key: 'flow', icon: 'stateInProgress', children: t`拖不過去：流程要先經過別的狀態、先填欄位，或要特定角色` },
          {
            key: 'share',
            icon: 'share',
            children: (
              <Trans>
                <UiButton icon="share">分享</UiButton> 複製連結，貼給別人就能打開
              </Trans>
            ),
          },
          { key: 'delete', icon: 'restore', children: t`刪錯了：專案的「已刪除的項目」能復原` },
        ]}
      />
    </HelpSection>
  );
}

function Comments() {
  const { t } = useLingui();
  return (
    <HelpSection id="notifications" title={t`6. 留言、提及與通知`}>
      <StepFlow
        label={t`提及之後的通知`}
        steps={[
          {
            key: 'mention',
            icon: 'mention',
            title: t`留言打 @ 選人`,
            detail: (
              <Trans>
                按 <UiButton>送出留言</UiButton>
              </Trans>
            ),
          },
          { key: 'inbox', icon: 'notifications', title: t`對方的收件匣`, detail: t`畫面角落也跳出提示` },
          { key: 'mail', icon: 'mail', title: t`5 分鐘沒讀`, detail: t`寄 Email，同一段時間併成一封` },
        ]}
      />
      <IconList
        label={t`通知的設定`}
        items={[
          { key: 'follow', icon: 'following', children: t`關注：建立、負責、留言、被提及的項目會自動關注，不想收就按掉` },
          {
            key: 'inbox',
            icon: 'notifications',
            children: (
              <Trans>
                <Link to="/inbox">收件匣</Link>：全部／指派給我／提及與回覆
              </Trans>
            ),
          },
          {
            key: 'settings',
            icon: 'settings',
            children: (
              <Trans>
                <Link to="/account/notifications">設定 → 通知</Link>：提示要完整、精簡或不顯示，Email 開或關
              </Trans>
            ),
          },
        ]}
      />
    </HelpSection>
  );
}

function Assistant() {
  const { t } = useLingui();
  return (
    <HelpSection id="assistant" title={t`7. 請 AI 助理幫忙`}>
      <StepFlow
        label={t`AI 助理怎麼幫你改東西`}
        steps={[
          { key: 'ask', icon: 'sparkles', title: t`說你要做什麼`, detail: t`可以附上會議紀錄、截圖` },
          { key: 'card', icon: 'fileDocument', title: t`助理提出建議卡`, detail: t`列出要改什麼` },
          {
            key: 'apply',
            icon: 'check',
            title: t`你按「套用」才會改`,
            detail: t`以你的身分、照你的權限`,
          },
        ]}
      />
      <ProposalMock />
      <IconList
        label={t`可以這樣問`}
        items={[
          { key: 'split', icon: 'quote', children: t`「把這份會議紀錄拆成任務，指派給負責的人，下週五到期」` },
          { key: 'due', icon: 'quote', children: t`「我這週到期的有哪些？哪些過期了？」` },
          { key: 'move', icon: 'quote', children: t`「把 WEB-12 改成進行中，留言說我明天開始做」` },
          {
            key: 'shots',
            icon: 'quote',
            children: t`「這是客戶回報的問題，幫我開任務」（附上截圖）：助理會先問截圖要附到哪個任務，按「全部建立」時一起附上`,
          },
        ]}
      />
      <HelpNote>
        <Trans>
          找不到「AI 助理」：組織還沒開 AI。管理員允許的話，可以到 <Link to="/account/ai">設定 → 我的 AI 助理</Link>接自己的帳號。
        </Trans>
      </HelpNote>
    </HelpSection>
  );
}

function NextSteps() {
  const { t } = useLingui();
  return (
    <HelpSection id="next" title={t`8. 接下來`}>
      <Tiles
        label={t`接下來可以看的頁面`}
        tiles={[
          { key: 'overview', icon: 'overview', title: t`專案總覽`, hint: t`每個專案過期、停滯的有幾個`, to: '/overview' },
          { key: 'knowledge', icon: 'knowledge', title: t`知識庫`, hint: t`流程、規範、交接文件`, to: '/knowledge' },
          { key: 'sites', icon: 'sites', title: t`網站`, hint: t`每個網站的網址、主機、部署方式`, to: '/sites' },
          { key: 'integrations', icon: 'link', title: t`命令列與整合`, hint: t`接上 Claude Code、Codex`, to: '/account/integrations' },
          { key: 'learn', icon: 'learn', title: t`學習中心`, hint: t`看板、Scrum 這些方式怎麼用在專案上`, to: '/learn' },
        ]}
      />
    </HelpSection>
  );
}

function Faq() {
  const { t } = useLingui();
  return (
    <HelpSection id="faq" title={t`常見問題`}>
      <FaqItem question={t`側欄沒有我要的專案。`}>
        {t`先看「專案」右邊的箭頭：專案清單收起來時整份都藏著，按一下就展開。展開了還是沒有，表示你還不是那個專案的成員，請專案的管理員把你加進去。`}
      </FaqItem>
      <FaqItem question={t`負責人的選單裡找不到某個人。`}>
        {t`帳號被停用的人不能再被指派，也不能被 @ 提及；他原本負責的項目照舊顯示，名稱後面寫著「（已停用）」，篩選時還找得到。要換人，把項目改派給別人就好。`}
      </FaqItem>
      <FaqItem question={t`我看得到專案，卻只看得到幾個項目。`}>
        {t`你的角色只能看自己負責或建立的項目（「執行者」）；要看全部請管理員調整角色。`}
      </FaqItem>
      <FaqItem question={t`怎麼只看和某個網站有關的項目？`}>
        <Trans>
          專案的表格與<Link to="/my-work">我的工作</Link>的 <UiButton>更多條件</UiButton> 裡有「網站」，選了之後只剩連到那個網站的項目，<UiButton>更多條件</UiButton> 上的數字會算進它，選回「所有網站」就拿掉（組織還沒有網站時不會出現）。專案的表格另外可以從 <UiButton>顯示的欄位</UiButton> 打開「網站」欄，一眼看到每個項目連到哪些網站；這一欄預設不顯示。
        </Trans>
      </FaqItem>
      <FaqItem question={t`怎麼只看某個週期或里程碑的項目？`}>
        <Trans>
          <Link to="/my-work">我的工作</Link>的 <UiButton>更多條件</UiButton> 裡有「週期」與「里程碑」。「週期」可以選「目前的週期」，也就是每個專案各自目前進行中的那一個；選了專案之後，還可以選那個專案的某一個週期。「里程碑」要先選了專案才會出現。
        </Trans>
      </FaqItem>
      <FaqItem question={t`看板上拖不動卡片，或選不到某個狀態。`}>
        {t`流程限制了這一步：可能要先經過別的狀態、先填某個欄位，或只有特定的角色能做。`}
      </FaqItem>
      <FaqItem question={t`沒收到 Email。`}>
        <Trans>
          確認 <Link to="/account/notifications">設定 → 通知</Link>的 Email 開著；5 分鐘內在網頁上讀過的不寄，組織還沒設定寄信時也不寄。
        </Trans>
      </FaqItem>
      <FaqItem question={t`被登出了。`}>
        {t`別的裝置改了密碼、或管理員重設了密碼，用新密碼重新登入；帳號被停用就請找管理員。`}
      </FaqItem>
      <FaqItem question={t`（組織擁有者）怎麼看 ${PRODUCT_NAME} 的版本、升到新版？`}>
        <Trans>
          到 <Link to="/system">設定 → 版本與升級</Link>：上面是目前的版本，「新版本」列出比較新的發行版與說明，按「立即檢查」馬上再查一次。
        </Trans>{' '}
        {t`主機上裝了更新程式的話，按「升級到 X」，確認之後會先備份、再切換與遷移；期間所有人會中斷約一到三分鐘，失敗會自動退回上一版的程式。`}{' '}
        {t`還沒裝更新程式，頁面會告訴你怎麼裝，也可以在主機上手動升級。`}{' '}
        {t`升級（或重新部署）之後，其他人還開著的分頁會在畫面上緣浮出「${PRODUCT_NAME} 已經更新了」，按「重新整理」就換成新版；按「稍後」這個分頁先不再提醒，直到下一次又換版。`}
      </FaqItem>
    </HelpSection>
  );
}

/** 快速上手：第一次用 Kumi 的人照著做大約十五分鐘，從登入一路到請 AI 助理幫忙。 */
export function QuickStart() {
  const { t } = useLingui();
  return (
    <>
      <HelpLead>{t`第一次用 ${PRODUCT_NAME}？照著這一章做，大約十五分鐘。`}</HelpLead>
      <SignIn />
      <Layout />
      <MyWork />
      <Projects />
      <Items />
      <Comments />
      <Assistant />
      <NextSteps />
      <Faq />
    </>
  );
}
