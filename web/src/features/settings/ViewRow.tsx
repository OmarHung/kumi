import { t } from '@lingui/core/macro';
import type { StateCategory, ViewDefinition } from '../../api/blueprint';
import { IconButton } from '../../components/IconButton/IconButton';
import { Select } from '../../components/Select/Select';
import { removeView, restoreView, STATE_CATEGORY_ORDER, updateView, updateViewFilter, viewStatus } from '../../domain/settingsViews';
import { cx } from '../../lib/cx';
import { updateThenFocus } from '../../lib/updateThenFocus';
import { Checklist, checkedNames } from './Checklist';
import { IssueMessages, ROW_CLASSES, StatusBadge } from './RowParts';
import { elementId, issueBinding, useSettingsEditor } from './SettingsContext';
import {
  ANY_ASSIGNEE,
  ASSIGNEE_OPTIONS,
  CATEGORY_OPTIONS,
  columnOptions,
  DIRECTION_OPTIONS,
  groupOptions,
  LAYOUT_OPTIONS,
  NO_SORT,
  roleOptions,
  sortFieldOptions,
  STATE_GROUP_VALUE,
  stateOptions,
  typeOptions,
} from './viewOptions';
import controls from './SettingsControls.module.css';
import styles from './Settings.module.css';

function viewTarget(view: string) {
  return { kind: 'view', view } as const;
}

interface ViewProps {
  readonly view: ViewDefinition;
  /** 操作的名稱用目前藍圖裡的（正在改的名字一直變）；新的檢視用 key。 */
  readonly label: string;
}

function labelOf(base: readonly ViewDefinition[], view: ViewDefinition): string {
  const name = base.find((candidate) => candidate.key === view.key)?.name ?? view.key;
  return t`檢視「${name}」`;
}

function ViewName({ view, label }: ViewProps) {
  const editor = useSettingsEditor();
  const binding = issueBinding(editor, viewTarget(view.key));
  if (!editor.canEdit) {
    return <span className={styles.name}>{view.name}</span>;
  }
  return (
    <input
      className={controls.input}
      aria-label={t`${label}的名稱`}
      value={view.name}
      aria-invalid={binding.isInvalid || undefined}
      aria-describedby={binding.describedBy}
      onChange={(event) => { editor.update((draft) => updateView(draft, view.key, { name: event.target.value })); }}
    />
  );
}

function nameOf(options: readonly { readonly value: string; readonly label: string }[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function boardDetail(groupName: string): string {
  return t`依${groupName}分欄`;
}

function sortDetail(fieldName: string, directionName: string): string {
  return t`依${fieldName}${directionName}`;
}

/** 版面，以及跟著版面走的那一項：表格是排序（只用第一個），看板是依什麼分欄。 */
function ViewLayout({ view, label }: ViewProps) {
  const editor = useSettingsEditor();
  const sort = view.sort?.[0];
  const sorts = sortFieldOptions(editor.draft, view);
  const groups = groupOptions(editor.draft, view);
  const group = view.groupBy ?? STATE_GROUP_VALUE;
  if (!editor.canEdit) {
    const detail = view.type === 'board' ? boardDetail(nameOf(groups, group)) : sort === undefined ? t`不排序` : sortDetail(nameOf(sorts, sort.field), nameOf(DIRECTION_OPTIONS, sort.direction));
    const layoutName = nameOf(LAYOUT_OPTIONS, view.type);
    return <span className={styles.category}>{t`${layoutName}，${detail}`}</span>;
  }
  const update = (patch: Parameters<typeof updateView>[2]) => { editor.update((draft) => updateView(draft, view.key, patch)); };
  return (
    <>
      <Select size="sm" width="content" aria-label={t`${label}的版面`} value={view.type} options={LAYOUT_OPTIONS} onChange={(type) => { update({ type: type === 'board' ? 'board' : 'table' }); }} />
      {view.type === 'board' ? (
        <Select size="sm" width="content" aria-label={t`${label}依什麼分欄`} value={group} options={groups} onChange={(groupBy) => { update({ groupBy }); }} />
      ) : (
        <>
          <Select
            size="sm"
            width="content"
            aria-label={t`${label}的排序`}
            value={sort?.field ?? NO_SORT}
            options={sorts}
            onChange={(field) => { update({ sort: field === NO_SORT ? [] : [{ field, direction: sort?.direction ?? 'asc' }] }); }}
          />
          {sort !== undefined && (
            <Select
              size="sm"
              width="content"
              aria-label={t`${label}排序的方向`}
              value={sort.direction}
              options={DIRECTION_OPTIONS}
              onChange={(direction) => { update({ sort: [{ field: sort.field, direction: direction === 'desc' ? 'desc' : 'asc' }] }); }}
            />
          )}
        </>
      )}
    </>
  );
}

/** 篩選：類型、狀態、狀態類別（都沒勾就是不篩）與負責人。 */
function ViewFilters({ view, label }: ViewProps) {
  const editor = useSettingsEditor();
  const types = typeOptions(editor.draft);
  const states = stateOptions(editor.draft, view);
  const filter = view.filter ?? {};
  if (!editor.canEdit) {
    const typesText = checkedNames(types, filter.itemTypes ?? [], t`所有類型`);
    const statesText = checkedNames(states, filter.states ?? [], t`所有狀態`);
    const categoriesText = checkedNames(CATEGORY_OPTIONS, filter.stateCategories ?? [], t`不限`);
    const assigneeText = nameOf(ASSIGNEE_OPTIONS, filter.assignee ?? ANY_ASSIGNEE);
    return (
      <p className={styles.note}>
        {t`類型：${typesText}；狀態：${statesText}；狀態類別：${categoriesText}；負責人：${assigneeText}`}
      </p>
    );
  }
  const update = (patch: Parameters<typeof updateViewFilter>[2]) => { editor.update((draft) => updateViewFilter(draft, view.key, patch)); };
  return (
    <>
      <Checklist legend={t`${label}的類型（都沒勾是全部）`} options={types} value={filter.itemTypes ?? []} onChange={(itemTypes) => { update({ itemTypes }); }} />
      <Checklist legend={t`${label}的狀態（都沒勾是全部）`} options={states} value={filter.states ?? []} onChange={(next) => { update({ states: next }); }} />
      <Checklist
        legend={t`${label}的狀態類別（都沒勾是不限）`}
        options={CATEGORY_OPTIONS}
        value={filter.stateCategories ?? []}
        onChange={(next) => { update({ stateCategories: STATE_CATEGORY_ORDER.filter((category: StateCategory) => next.includes(category)) }); }}
      />
      <div className={styles.inlineField}>
        <span className={styles.category}>{t`負責人`}</span>
        <Select
          size="sm"
          width="content"
          aria-label={t`${label}的負責人條件`}
          value={filter.assignee ?? ANY_ASSIGNEE}
          options={ASSIGNEE_OPTIONS}
          onChange={(assignee) => { update({ assignee: assignee === 'me' || assignee === 'unassigned' ? assignee : undefined }); }}
        />
      </div>
    </>
  );
}

/** 表格顯示哪些欄：套用這個檢視時，專案頁把「顯示的欄位」換成這幾欄。都沒勾是不動每個人自己的欄位。看板沒有。 */
function ViewColumns({ view, label }: ViewProps) {
  const editor = useSettingsEditor();
  const options = columnOptions(editor.draft);
  if (view.type !== 'table') return null;
  if (!editor.canEdit) {
    const columnsText = checkedNames(options, view.columns ?? [], t`不指定`);
    return <p className={styles.note}>{t`顯示的欄位：${columnsText}`}</p>;
  }
  return (
    <Checklist
      legend={t`${label}顯示的欄位（都沒勾是不指定）`}
      options={options}
      value={view.columns ?? []}
      onChange={(columns) => { editor.update((draft) => updateView(draft, view.key, { columns })); }}
    />
  );
}

/** 列給哪些角色：都沒勾是所有成員。只決定選單列不列，不是權限。 */
function ViewAudience({ view, label }: ViewProps) {
  const editor = useSettingsEditor();
  const roles = roleOptions(editor.draft);
  if (!editor.canEdit) {
    const audienceText = checkedNames(roles, view.visibleTo ?? [], t`所有成員`);
    return <p className={styles.note}>{t`列給：${audienceText}`}</p>;
  }
  return (
    <Checklist
      legend={t`${label}列給這些角色（都沒勾是所有成員）`}
      options={roles}
      value={view.visibleTo ?? []}
      onChange={(next) => { editor.update((draft) => updateView(draft, view.key, { visibleTo: next.length === 0 ? undefined : next })); }}
    />
  );
}

interface ViewRowProps {
  readonly view: ViewDefinition;
  readonly addButtonId: string;
  /** 這個檢視的條件專案頁表達不出來，不會列在「檢視」選單裡（domain/blueprintViews.ts）。 */
  readonly isUnlisted: boolean;
}

/** 一個檢視：名稱、key、版面與排序或分欄、篩選、列給誰；可以刪除（換到「要刪除」那一列，可以復原）。 */
export function ViewRow({ view, addButtonId, isUnlisted }: ViewRowProps) {
  const editor = useSettingsEditor();
  const target = viewTarget(view.key);
  const label = labelOf(editor.base.views ?? [], view);
  const status = viewStatus(editor.base, editor.draft, view.key);
  const remove = () => {
    // 原本就有的檢視換到「要刪除」那一列；剛新增的直接不見，回到「新增檢視」。
    const ids = [elementId(editor.idPrefix, target, 'restore'), addButtonId];
    updateThenFocus(() => { editor.update((draft) => removeView(draft, view.key)); }, ids);
  };
  return (
    <li className={cx(styles.row, styles.fieldRow, ROW_CLASSES[status])}>
      <div className={styles.cells}>
        <ViewName view={view} label={label} />
        <span className={styles.details}>
          <ViewLayout view={view} label={label} />
          <span className={styles.key}>{view.key}</span>
          <StatusBadge status={status} />
        </span>
      </div>
      {editor.canEdit && (
        <div className={styles.actions}>
          <IconButton id={elementId(editor.idPrefix, target, 'delete')} icon="delete" size="sm" label={t`刪除${label}`} onClick={remove} />
        </div>
      )}
      <ViewFilters view={view} label={label} />
      <ViewColumns view={view} label={label} />
      <ViewAudience view={view} label={label} />
      {isUnlisted && <p className={styles.note}>{t`這個檢視的條件專案頁表達不出來，不會列在「檢視」選單裡：看板不能篩狀態，類型只能是全部或預設流程的那幾種；條件也不能一個狀態都對不到。`}</p>}
      <IssueMessages binding={issueBinding(editor, target)} />
    </li>
  );
}

/** 要刪除的檢視：可以復原。 */
export function RemovedViewRow({ view }: { readonly view: ViewDefinition }) {
  const editor = useSettingsEditor();
  const viewName = view.name;
  const target = viewTarget(view.key);
  const restore = () => {
    updateThenFocus(() => { editor.update((draft) => restoreView(editor.base, draft, view.key)); }, [elementId(editor.idPrefix, target, 'delete')]);
  };
  return (
    <li className={cx(styles.row, styles.fieldRow, styles.rowRemoved)}>
      <div className={styles.cells}>
        <span className={cx(styles.name, styles.removedName)}>{view.name}</span>
        <span className={styles.details}>
          <span className={styles.key}>{view.key}</span>
          <StatusBadge status="removed" />
        </span>
      </div>
      <div className={styles.actions}>
        <IconButton id={elementId(editor.idPrefix, target, 'restore')} icon="restore" size="sm" label={t`復原檢視「${viewName}」`} onClick={restore} />
      </div>
      <p className={styles.note}>{t`送出後這個檢視會從專案頁的「檢視」選單拿掉；項目不受影響，每個人自己存的檢視也不受影響。`}</p>
      <IssueMessages binding={issueBinding(editor, target)} />
    </li>
  );
}
