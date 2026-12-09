import { useLingui } from '@lingui/react/macro';
import { errorMessage } from '../../api/http';
import { useParentCandidates } from '../../api/queries';
import { Button } from '../../components/Button/Button';
import { SelectField, TextField } from '../../components/Field/Field';
import { FormAlert } from '../../components/FormAlert/FormAlert';
import { Icon } from '../../components/Icon/Icon';
import type { SelectOption } from '../../components/Select/Select';
import type { ItemFilters } from '../../domain/itemFilters';
import { MAX_TITLE_LENGTH } from './cells/drafts';
import { CreatedStatus } from './CreatedStatus';
import { ItemTypeField } from './ItemTypeField';
import { useProjectTable } from './ProjectTableContext';
import { toolbarFieldProps, type ToolbarFieldProps } from './toolbarField';
import { useQuickAdd, type QuickAdd, type QuickAddState } from './useQuickAdd';
import styles from './QuickAddItem.module.css';

interface ParentFieldProps extends ToolbarFieldProps {
  readonly types: readonly string[];
  readonly value: string;
  readonly error: string | undefined;
  readonly onChange: (parentKey: string) => void;
}

/** 上層項目：沒有上層項目加上讀到的候選（讀到之前清單裡只有「沒有上層項目」，提示說正在載入）。選了只是填好，和標題一起送出。 */
function ParentField({ types, value, error, onChange, isToolbar }: ParentFieldProps) {
  const { t } = useLingui();
  const { detail } = useProjectTable();
  const candidates = useParentCandidates(detail.project.key, types, true);
  const loadErrorText = candidates.isError ? errorMessage(candidates.error) : '';
  const loadProblem = candidates.isError ? t`讀不到可以選的項目：${loadErrorText}` : undefined;
  const hint = candidates.isPending ? t`正在載入可以選的項目…` : loadProblem;
  const options: SelectOption[] = [
    { value: '', label: t`沒有上層項目` },
    ...(candidates.data ?? []).map((candidate) => ({ value: candidate.key, label: `${candidate.key} ${candidate.title}` })),
  ];
  return <SelectField {...toolbarFieldProps(isToolbar)} label={t`上層項目`} value={value} hint={hint} error={error} options={options} onChange={onChange} />;
}

interface QuickAddFieldsProps extends ToolbarFieldProps {
  readonly quickAdd: QuickAdd;
  readonly placeholder: string;
}

/**
 * 快速新增的欄位：類型（多於一種才要選）、上層項目（類型有限制才出現）、標題。表格上方的那一列（isToolbar：
 * 矮一號、標籤視覺上隱藏）與窄螢幕的對話框（標籤看得到）共用。
 */
export function QuickAddFields({ quickAdd, placeholder, isToolbar }: QuickAddFieldsProps) {
  const { t } = useLingui();
  const { itemTypes, parentTypes, hasTypes, hasParent, draft, setDraft, titleRef, create } = quickAdd;
  return (
    <>
      {hasTypes && (
        <ItemTypeField isToolbar={isToolbar} types={itemTypes} value={draft.type} error={create.fieldErrors.type} onChange={(type) => { setDraft({ ...draft, type, parentKey: '' }); }} />
      )}
      {hasParent && (
        <ParentField isToolbar={isToolbar} types={parentTypes} value={draft.parentKey} error={create.fieldErrors.parent} onChange={(parentKey) => { setDraft({ ...draft, parentKey }); }} />
      )}
      <TextField
        {...toolbarFieldProps(isToolbar)}
        ref={titleRef}
        className={styles.title}
        label={t`標題`}
        value={draft.title}
        maxLength={MAX_TITLE_LENGTH}
        autoComplete="off"
        placeholder={placeholder}
        error={create.fieldErrors.title}
        isErrorInside={isToolbar}
        onChange={(event) => {
          setDraft({ ...draft, title: event.target.value });
          create.clearFieldError('title');
        }}
      />
    </>
  );
}

// 「已新增 AGY-25。」加「開啟」搬到 CreatedStatus.tsx；下層項目的快速新增照舊從這裡匯入。
export { CreatedStatus };

interface QuickAddItemProps {
  /** 目前表格的條件：新增的項目放進這份清單的最上面，類型與負責人沿用它。 */
  readonly filters: ItemFilters;
  /** 打到一半的內容（不隨寬窄換掉，見 useQuickAddState）。 */
  readonly state: QuickAddState;
}

/**
 * 表頭下面的第一列快速新增（docs/DESIGN.md 8.3）：不是卡片，看起來是表格的第一列——高度和一列一樣、下緣一條細線、
 * 勾選框那一欄的位置是加號、類型與標題的框都不畫外框。欄位的標籤視覺上隱藏（名稱還在），標題框的提示文字說明怎麼用；
 * 標題的錯誤畫在標題框裡（這一列不變高），對不到欄位的錯誤浮在這一列下面。
 * 實心的「新增」平常看不見（Enter 就是新增），輸入框有字才出現；一直在 DOM 裡，按得到、報讀軟體也唸得到。
 */
export function QuickAddItem({ filters, state }: QuickAddItemProps) {
  const { t } = useLingui();
  const quickAdd = useQuickAdd(filters, state);
  const { create, draft } = quickAdd;
  const isSubmitShown = draft.title.trim() !== '' || create.isPending;
  return (
    <form className={styles.form} aria-label={t`新增項目`} noValidate onSubmit={quickAdd.handleSubmit}>
      <div className={styles.alert}>
        <FormAlert message={create.formError} />
      </div>
      <div className={styles.row}>
        <span className={styles.lead}>
          <Icon name="add" className={styles.icon} />
        </span>
        <QuickAddFields isToolbar quickAdd={quickAdd} placeholder={t`新增項目：輸入標題後按 Enter`} />
        <Button type="submit" variant="primary" size="sm" className={styles.submit} data-shown={String(isSubmitShown)} disabled={create.isPending}>
          {create.isPending ? t`新增中…` : t`新增`}
        </Button>
        <CreatedStatus created={create.created} className={styles.status} />
      </div>
    </form>
  );
}
