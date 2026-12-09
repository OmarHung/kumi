import { t } from '@lingui/core/macro';
import type { ItemTypeDefinition } from '../../api/blueprint';
import { IconButton } from '../../components/IconButton/IconButton';
import { Notice } from '../../components/Notice/Notice';
import { itemTypeAutomationReminder } from '../../domain/settingsAutomations';
import { displayName } from '../../domain/settingsNames';
import { itemTypeReferences, restoreItemType, type ItemTypeReference } from '../../domain/settingsTypeRemoval';
import { cx } from '../../lib/cx';
import { updateThenFocus } from '../../lib/updateThenFocus';
import { IssueMessages, StatusBadge } from './RowParts';
import { elementId, issueBinding, useSettingsEditor, type SettingsEditorValue } from './SettingsContext';
import { workflowName } from './TypeMoves';
import styles from './Settings.module.css';
import { clauseSeparator, listSeparator } from '../../domain/listText';

function typeTarget(itemType: string) {
  return { kind: 'itemType', itemType } as const;
}

function typeName(editor: SettingsEditorValue, typeKey: string): string {
  const type = editor.draft.itemTypes.find((candidate) => candidate.key === typeKey);
  return type === undefined ? typeKey : displayName(type);
}

function viewName(editor: SettingsEditorValue, viewKey: string): string {
  return editor.draft.views.find((view) => view.key === viewKey)?.name ?? viewKey;
}

/** 「類型「任務」可以掛的上層」「檢視「給客戶看」的類型篩選」。 */
function referenceName(editor: SettingsEditorValue, reference: ItemTypeReference): string {
  if (reference.kind === 'parent') {
    const itemTypeName = typeName(editor, reference.itemType);
    return t`類型「${itemTypeName}」可以掛的上層`;
  }
  const name = viewName(editor, reference.view);
  return t`檢視「${name}」的類型篩選`;
}

/** 拿掉之後清單變空：類型不能再有上層；檢視不再篩選類型，範圍變寬。只提醒、不擋送出。 */
function emptiedNote(editor: SettingsEditorValue, references: readonly ItemTypeReference[]): string {
  const separator = listSeparator();
  const types = references.flatMap((reference) => {
    if (reference.kind !== 'parent' || !reference.becomesEmpty) return [];
    const name = typeName(editor, reference.itemType);
    return [t`「${name}」`];
  });
  const views = references.flatMap((reference) => {
    if (reference.kind !== 'view' || !reference.becomesEmpty) return [];
    const name = viewName(editor, reference.view);
    return [t`檢視「${name}」`];
  });
  const typeNames = types.join(separator);
  const viewNames = views.join(separator);
  const parts = [
    types.length > 0 ? t`${typeNames}不能再掛在任何類型底下` : '',
    views.length > 0 ? t`${viewNames}不再篩選類型（所有類型都會列出）` : '',
  ].filter((part) => part !== '');
  if (parts.length === 0) return '';
  const text = parts.join(clauseSeparator());
  return t`注意：拿掉之後，${text}。`;
}

interface Note {
  readonly id: string;
  readonly text: string;
  readonly isWarning: boolean;
}

function notesOf(editor: SettingsEditorValue, type: ItemTypeDefinition): readonly Note[] {
  const target = typeTarget(type.key);
  const references = itemTypeReferences(editor.draft, type.key);
  const referenceNames = references.map((reference) => referenceName(editor, reference)).join(listSeparator());
  const referenceText = references.length === 0 ? '' : t`也會從${referenceNames}拿掉這個類型。`;
  const notes = [
    { part: 'removal', text: t`還有這種項目時，預覽頁會擋下：要先刪除這些項目或改成別的類型。`, isWarning: false },
    { part: 'references', text: referenceText, isWarning: false },
    { part: 'emptied', text: emptiedNote(editor, references), isWarning: true },
    { part: 'automation', text: itemTypeAutomationReminder(editor.base, type.key), isWarning: true },
  ];
  return notes.filter((note) => note.text !== '').map((note) => ({ ...note, id: elementId(editor.idPrefix, target, note.part) }));
}

/**
 * 要刪除的類型：說明還有項目時會被擋下、會一起拿掉哪些引用、拿掉之後變寬的地方與自動化的提醒，可以復原。
 * 刪除後焦點到「復原」，這些說明（與伺服器的問題）都用 aria-describedby 連過去。
 */
export function RemovedItemTypeRow({ type }: { readonly type: ItemTypeDefinition }) {
  const editor = useSettingsEditor();
  const target = typeTarget(type.key);
  const binding = issueBinding(editor, target);
  const notes = notesOf(editor, type);
  const workflowLabel = workflowName(editor, type.workflow);
  const typeLabel = type.name;
  const describedBy = [...notes.map((note) => note.id), ...(binding.describedBy === undefined ? [] : [binding.describedBy])].join(' ');
  const restore = () => {
    updateThenFocus(() => { editor.update((draft) => restoreItemType(editor.base, draft, type.key)); }, [elementId(editor.idPrefix, target, 'delete')]);
  };
  return (
    <li className={cx(styles.row, styles.fieldRow, styles.rowRemoved)}>
      <div className={styles.cells}>
        <span className={cx(styles.name, styles.removedName)}>{type.name}</span>
        <span className={styles.details}>
          <span className={styles.category}>{t({ message: `流程：${workflowLabel}`, context: `專案的狀態流程` })}</span>
          <span className={styles.key}>{type.key}</span>
          <StatusBadge status="removed" />
        </span>
      </div>
      <div className={styles.actions}>
        <IconButton
          id={elementId(editor.idPrefix, target, 'restore')}
          icon="restore"
          size="sm"
          label={t`復原類型「${typeLabel}」`}
          aria-describedby={describedBy}
          onClick={restore}
        />
      </div>
      {notes.map((note) =>
        note.isWarning ? (
          <Notice key={note.id} id={note.id} tone="warning" role="none" className={styles.rowNotice}>
            {note.text}
          </Notice>
        ) : (
          <p key={note.id} id={note.id} className={styles.note}>
            {note.text}
          </p>
        ),
      )}
      <IssueMessages binding={binding} />
    </li>
  );
}
