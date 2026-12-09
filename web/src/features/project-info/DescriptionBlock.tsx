import { useId, useRef, useState, type RefObject } from 'react';
import { useLingui } from '@lingui/react/macro';
import type { DescriptionTemplate, Instant } from '../../api/types';
import { useDescriptionTemplates } from '../../api/projectDescription';
import { Button } from '../../components/Button/Button';
import { IconButton } from '../../components/IconButton/IconButton';
import { SelectField } from '../../components/Field/Field';
import { Markdown } from '../../components/Markdown/Markdown';
import { formatInstant } from '../../domain/time';
import { DescriptionForm } from './DescriptionForm';
import { useDescriptionEditor, type DescriptionEditorOptions } from './useDescriptionEditor';
import styles from './ProjectInfo.module.css';

/** 專案說明沒有成員的提及（不通知人），所以「@名稱」一律照原文。 */
const NO_MENTIONS: ReadonlyMap<string, string> = new Map();
const BLANK_FORMAT = '__blank__';

function UpdatedLine({ description }: { readonly description: DescriptionContent }) {
  const { t } = useLingui();
  if (description.updatedAt === null) return null;
  const when = formatInstant(description.updatedAt);
  const { updatedByName } = description;
  const text = updatedByName === null ? t`更新於 ${when}` : t`最後由 ${updatedByName} 於 ${when} 更新`;
  return <p className={styles.updated}>{text}</p>;
}

function bodyOf(templates: readonly DescriptionTemplate[], formatId: string): string {
  return templates.find((template) => template.id === formatId)?.body ?? '';
}

interface StartWritingProps {
  readonly entryRef: RefObject<HTMLButtonElement | null>;
  readonly onStart: (initial: string) => void;
}

/** 讀不到說明格式：說一聲、給「重試」；下拉只剩「空白」，照樣能從空白開始寫。 */
function TemplatesFailed({ onRetry }: { readonly onRetry: () => void }) {
  const { t } = useLingui();
  return (
    <p className={styles.templatesFailed}>
      {t`說明格式讀不到。`}
      <Button size="sm" variant="ghost" onClick={onRetry}>
        {t`重試`}
      </Button>
    </p>
  );
}

/**
 * 能改的人看到的空白狀態：選說明格式（預設是 isDefault 那一份，另有「空白」）再「開始寫」；格式只是填進編輯器的起點。
 * 載入中下拉只有「載入中…」、不能開始寫（不先顯示「空白」再跳成預設的格式）；讀不到時只剩「空白」。
 */
function StartWriting({ entryRef, onStart }: StartWritingProps) {
  const { t } = useLingui();
  const templates = useDescriptionTemplates();
  const [choice, setChoice] = useState<string | null>(null);
  const list = templates.data ?? [];
  const defaultId = list.find((template) => template.isDefault)?.id ?? BLANK_FORMAT;
  const formatId = choice ?? defaultId;
  const blank = { value: BLANK_FORMAT, label: t`空白`, startsGroup: list.length > 0 };
  const options = templates.isPending ? [] : [...list.map((template) => ({ value: template.id, label: template.name })), blank];
  return (
    <>
      <div className={styles.start}>
        <SelectField
          className={styles.format}
          label={t`說明格式`}
          value={templates.isPending ? '' : formatId}
          options={options}
          placeholder={templates.isPending ? t`載入中…` : undefined}
          disabled={templates.isPending}
          onChange={setChoice}
        />
        <Button
          ref={entryRef}
          variant="primary"
          disabled={templates.isPending}
          onClick={() => {
            onStart(bodyOf(list, formatId));
          }}
        >
          {t`開始寫`}
        </Button>
      </div>
      {templates.isError && (
        <TemplatesFailed
          onRetry={() => {
            void templates.refetch();
          }}
        />
      )}
    </>
  );
}

/** 畫面上的字：專案說明與網站說明各自的標題與說法。 */
export interface DescriptionCopy {
  readonly heading: string;
  readonly editLabel: string;
  readonly emptyText: string;
}

/** 目前的說明與最後一次更新（沒更新過是 null）。 */
export interface DescriptionContent {
  readonly text: string | null;
  readonly updatedAt: Instant | null;
  readonly updatedByName: string | null;
}

interface DescriptionBlockProps {
  readonly copy: DescriptionCopy;
  readonly description: DescriptionContent;
  readonly canEdit: boolean;
  /** 編輯的設定；entryRef 由這個元件給。 */
  readonly editing: Omit<DescriptionEditorOptions, 'entryRef' | 'current'>;
}

/**
 * 一份說明（專案說明、網站說明共用）：看的時候是 Markdown，按鉛筆才編輯；還沒寫時能改的人選說明格式再「開始寫」。
 * 編輯器與看的時候占同一個位置：標題列一直在，只換下面那一塊。
 */
export function DescriptionBlock({ copy, description, canEdit, editing }: DescriptionBlockProps) {
  const headingId = useId();
  const entryRef = useRef<HTMLButtonElement>(null);
  const editor = useDescriptionEditor({ ...editing, current: description.text, entryRef });
  // 不能改的人（權限剛被拿掉、網站封存了）不還原：存著的草稿留在分頁裡，不顯示成能編輯。
  const isEditing = canEdit && editor.draft !== null;
  const text = description.text;
  const editButton = canEdit && !isEditing && text !== null && (
    <IconButton
      ref={entryRef}
      icon="edit"
      label={copy.editLabel}
      size="sm"
      variant="ghost"
      onClick={() => {
        editor.start(text);
      }}
    />
  );
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.header}>
        <h2 id={headingId} className={styles.heading}>
          {copy.heading}
        </h2>
        {editButton}
      </div>
      {isEditing && editor.draft !== null ? (
        <DescriptionForm editor={editor} draft={editor.draft} />
      ) : text !== null ? (
        <>
          <Markdown text={text} mentionNames={NO_MENTIONS} hasAttachments={false} />
          <UpdatedLine description={description} />
        </>
      ) : (
        <div className={styles.empty}>
          <p className={styles.emptyText}>{copy.emptyText}</p>
          {canEdit && <StartWriting entryRef={entryRef} onStart={editor.start} />}
        </div>
      )}
    </section>
  );
}
