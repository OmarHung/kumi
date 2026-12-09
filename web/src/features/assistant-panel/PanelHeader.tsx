import { useLingui } from '@lingui/react/macro';
import { useAllConversations } from '../../api/assistant';
import { useProjects } from '../../api/queries';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton, IconLink } from '../../components/IconButton/IconButton';
import { Menu, type MenuItem } from '../../components/Menu/Menu';
import { Select, type SelectOption } from '../../components/Select/Select';
import { useIsCompact } from '../../lib/useMediaQuery';
import { noProjectLabel } from '../ai/aiLabels';
import { ItemPicker } from '../assistant/ItemPicker';
import { assistantPagePath } from '../work-items/itemLinks';
import { groupConversations } from './conversationGroups';
import type { PanelScope } from './panelMemory';
import styles from './AssistantPanel.module.css';
import compactStyles from './PanelHeader.module.css';
import { plainTitle } from '../assistant/composer/userMentionText';

/** 對話選單裡「選專案」的 Select 的 id：面板打開時焦點找它（AssistantPanel），不靠會跟語系變的名稱。 */
export const PROJECT_SELECT_ID = 'assistant-panel-project-select';

/** 選單裡「不選專案」那一項的值：專案代號只有英數字，不會撞到。 */
const NO_PROJECT_VALUE = '@none';

interface ProjectPickerProps {
  /** null 是「不選專案」；undefined 是還沒選。 */
  readonly projectKey: PanelScope;
  readonly isBusy: boolean;
  readonly onChoose: (projectKey: string | null) => void;
}

/**
 * 自己畫的選單，列出看得到、沒有封存的專案；一律可以選（2026-11-27 使用者要求）。在專案頁預設是那一頁的專案，
 * 換成別的專案或不選專案之後，面板留在選的那個，換到另一個專案的頁面時才再跟上（useAssistantProject）。回覆中不能換。
 */
function ProjectPicker({ projectKey, isBusy, onChoose }: ProjectPickerProps) {
  const { t } = useLingui();
  const projects = useProjects();
  const isCompact = useIsCompact();
  const listed = (projects.data ?? []).filter((project) => project.archivedAt === null || project.key === projectKey);
  // 第一項「不選專案」：問模板、規劃，請助理開新專案（組織的對話）。
  const options: readonly SelectOption[] = [
    { value: NO_PROJECT_VALUE, label: noProjectLabel() },
    ...listed.map((project, index) => ({
      value: project.key,
      label: `${project.name}（${project.key}）`,
      keywords: [project.key],
      ...(index === 0 ? { startsGroup: true } : {}),
    })),
  ];
  return (
    <Select
      id={PROJECT_SELECT_ID}
      aria-label={t`專案`}
      size="sm"
      width="content"
      value={projectKey === null ? NO_PROJECT_VALUE : (projectKey ?? '')}
      options={options}
      placeholder={t`選一個專案`}
      disabled={isBusy}
      // 窄螢幕只顯示代號（名稱在選單裡）：頁首一行放得下對話的名稱。
      {...(isCompact ? { display: <span className={compactStyles.projectCode}>{projectKey === null ? noProjectLabel() : (projectKey ?? t`選專案`)}</span>, showChevron: true, className: compactStyles.projectSelect } : {})}
      onChange={(value) => {
        onChoose(value === NO_PROJECT_VALUE ? null : value);
      }}
    />
  );
}

/** 對話選單的按鈕：寬螢幕寫「對話」，窄螢幕是目前對話的名稱。 */
function ConversationTrigger({ trigger, currentName }: { readonly trigger: object; readonly currentName: string }) {
  const { t } = useLingui();
  const isCompact = useIsCompact();
  return isCompact ? (
    // 窄螢幕：鈕上是目前對話的名稱（放不下用省略號），名稱前面帶「對話」讓報讀軟體知道這是選對話的鈕。
    <Button {...trigger} variant="ghost" className={compactStyles.conversationButton} aria-label={t`對話：${currentName}`}>
      <span className={compactStyles.conversationName}>{currentName}</span>
      <Icon name="chevronDown" />
    </Button>
  ) : (
    <Button {...trigger} size="sm">
      <Icon name="menu" />
      {t({ message: '對話', context: '選對話的選單' })}
    </Button>
  );
}

interface ConversationMenuProps {
  readonly projectKey: string | null;
  readonly conversationId: string | undefined;
  readonly isBusy: boolean;
  readonly onSelect: (id: string | undefined) => void;
  readonly onOpen: (projectKey: string | null, id: string) => void;
}

/**
 * 「新的對話」（目前的專案）加上自己所有的對話，依專案分組（組名是專案名稱，不選專案的叫「不選專案」）。
 * 選了別的專案的對話，面板連專案一起換。回覆中不能換（換了回覆就被中斷）。
 */
function ConversationMenu({ projectKey, conversationId, isBusy, onSelect, onOpen }: ConversationMenuProps) {
  const { t } = useLingui();
  const newConversation = t`新的對話`;
  // 還沒有標題的對話（標題要等第一輪回覆之後才有）：不能也叫「新的對話」，不然和上面開新對話的那一項分不出來。
  const untitledConversation = t`（還沒有標題）`;
  const conversations = useAllConversations();
  const projects = useProjects();
  const currentTitle = conversations.data?.find((conversation) => conversation.id === conversationId)?.title;
  const currentName = conversationId === undefined ? newConversation : currentTitle === null || currentTitle === undefined ? untitledConversation : plainTitle(currentTitle);
  const nameOf = (key: string | null) =>
    key === null ? noProjectLabel() : (projects.data?.find((project) => project.key === key)?.name ?? key);
  const blocked = isBusy ? { disabledReason: t`回覆還在進行，等它結束或先按「停止」。` } : {};
  const items: readonly MenuItem[] = [
    { key: 'new', label: newConversation, icon: 'add', isChecked: conversationId === undefined, onSelect: () => { onSelect(undefined); }, ...blocked },
    ...groupConversations(conversations.data ?? [], projectKey).flatMap((group) =>
      group.conversations.map(
        (conversation, index): MenuItem => {
          const title = conversation.title === null ? untitledConversation : plainTitle(conversation.title);
          return {
            key: conversation.id,
            label: conversation.isRunning ? t`${title}（回覆中）` : title,
            isChecked: conversation.id === conversationId,
            ...(index === 0 ? { groupLabel: nameOf(group.projectKey) } : {}),
            onSelect: () => {
              if (group.projectKey === projectKey) onSelect(conversation.id);
              else onOpen(group.projectKey, conversation.id);
            },
            ...blocked,
          };
        },
      ),
    ),
  ];
  return (
    <Menu
      menuLabel={t({ message: '對話', context: '選對話的選單' })}
      align="end"
      items={items}
      renderTrigger={(trigger) => <ConversationTrigger trigger={trigger} currentName={currentName} />}
    />
  );
}

const OPEN_PAGE_REASON_ID = 'assistant-panel-open-page-reason';

/**
 * 「開成整頁」：回覆中不能開——整頁版掛上時會重抓這則對話，伺服器那份還沒有正在長的訊息，會蓋掉面板串流寫進快取的內容，
 * 整頁版的「停止」也停不了面板這一條。回覆中標 aria-disabled 並說明原因（和對話選單同一套）。
 */
function OpenPageLink({ projectKey, conversationId, itemKey, isBusy }: { readonly projectKey: string | null; readonly conversationId: string | undefined; readonly itemKey: string | null; readonly isBusy: boolean }) {
  const { t } = useLingui();
  const busyReason = t`回覆還在進行，等它結束或先按「停止」。`;
  if (!isBusy) return <IconLink to={assistantPagePath(projectKey, conversationId, itemKey)} icon="expand" label={t`開成整頁`} />;
  return (
    <>
      <IconButton icon="expand" label={t`開成整頁`} description={busyReason} aria-disabled aria-describedby={OPEN_PAGE_REASON_ID} onClick={() => undefined} />
      <span id={OPEN_PAGE_REASON_ID} className="visually-hidden">
        {busyReason}
      </span>
    </>
  );
}

export interface PanelHeaderProps extends ProjectPickerProps {
  readonly conversationId: string | undefined;
  readonly itemKey: string | null;
  readonly onChooseItem: (itemKey: string | null) => void;
  readonly onSelectConversation: (id: string | undefined) => void;
  readonly onOpenConversation: (projectKey: string | null, id: string) => void;
  readonly onClose: () => void;
}

/** 窄螢幕的「新對話」：和對話選單裡「新的對話」同一件事，回覆中不能換。 */
function NewConversationButton({ isBusy, onSelect }: { readonly isBusy: boolean; readonly onSelect: (id: string | undefined) => void }) {
  const { t } = useLingui();
  return (
    <IconButton
      icon="add"
      label={t`新對話`}
      description={isBusy ? t`回覆還在進行，等它結束或先按「停止」。` : undefined}
      aria-disabled={isBusy || undefined}
      onClick={() => {
        if (!isBusy) onSelect(undefined);
      }}
    />
  );
}

/**
 * 窄螢幕（48rem 以下）的頁首，一行：對話（選對話的下拉，名稱放不下用省略號）、專案（只有代號）、新對話、關閉
 * （2026-11-27 使用者看過手機版設計稿後採用）。標題只留給報讀軟體與對話框的名稱；「開成整頁」留在同一行（只有圖示）。
 * 選項目放在下面細細的一列，只有選了專案才有。
 */
function CompactHeader({ projectKey, isBusy, onChoose, conversationId, itemKey, onChooseItem, onSelectConversation, onOpenConversation, onClose }: PanelHeaderProps) {
  const { t } = useLingui();
  return (
    <header className={`${styles.header} ${compactStyles.header}`}>
      <h2 className="visually-hidden" id="assistant-panel-title" tabIndex={-1}>
        {t`AI 助理`}
      </h2>
      <div className={compactStyles.row}>
        {projectKey !== undefined && (
          <ConversationMenu projectKey={projectKey} conversationId={conversationId} isBusy={isBusy} onSelect={onSelectConversation} onOpen={onOpenConversation} />
        )}
        <ProjectPicker projectKey={projectKey} isBusy={isBusy} onChoose={onChoose} />
        {projectKey !== undefined && <NewConversationButton isBusy={isBusy} onSelect={onSelectConversation} />}
        {projectKey !== undefined && <OpenPageLink projectKey={projectKey} conversationId={conversationId} itemKey={itemKey} isBusy={isBusy} />}
        <IconButton icon="close" label={t({ message: '關閉', context: '關閉面板的按鈕' })} onClick={onClose} />
      </div>
      {typeof projectKey === 'string' && (
        <div className={`${styles.contextRow} ${compactStyles.itemRow}`}>
          <ItemPicker projectKey={projectKey} itemKey={itemKey} onChange={onChooseItem} />
        </div>
      )}
    </header>
  );
}

/** 頁首：標題與「開成整頁」「關閉」；下面一列是專案與對話選單。窄螢幕換成一行的 CompactHeader。 */
export function PanelHeader(props: PanelHeaderProps) {
  const { t } = useLingui();
  const isCompact = useIsCompact();
  if (isCompact) return <CompactHeader {...props} />;
  const { projectKey, isBusy, onChoose, conversationId, itemKey, onChooseItem, onSelectConversation, onOpenConversation, onClose } = props;
  return (
    <header className={styles.header}>
      <div className={styles.titleRow}>
        <h2 className={styles.title} id="assistant-panel-title" tabIndex={-1}>
          <Icon name="sparkles" />
          {t`AI 助理`}
        </h2>
        {projectKey !== undefined && (
          <OpenPageLink projectKey={projectKey} conversationId={conversationId} itemKey={itemKey} isBusy={isBusy} />
        )}
        <IconButton icon="close" label={t({ message: '關閉', context: '關閉面板的按鈕' })} onClick={onClose} />
      </div>
      <div className={styles.contextRow}>
        <ProjectPicker projectKey={projectKey} isBusy={isBusy} onChoose={onChoose} />
        {projectKey !== undefined && (
          <ConversationMenu projectKey={projectKey} conversationId={conversationId} isBusy={isBusy} onSelect={onSelectConversation} onOpen={onOpenConversation} />
        )}
        {typeof projectKey === 'string' && <ItemPicker projectKey={projectKey} itemKey={itemKey} onChange={onChooseItem} />}
      </div>
    </header>
  );
}
