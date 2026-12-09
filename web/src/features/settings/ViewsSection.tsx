import { useLingui, Trans } from '@lingui/react/macro';
import { useState } from 'react';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { blueprintViewId, blueprintViewPresets } from '../../domain/blueprintViews';
import { buildChangeSet } from '../../domain/settingsChangeSet';
import { removedViews } from '../../domain/settingsViews';
import { AddViewDialog } from './AddViewDialog';
import { useSettingsEditor } from './SettingsContext';
import { sectionHeadingId } from './settingsSections';
import { RemovedViewRow, ViewRow } from './ViewRow';
import styles from './Settings.module.css';

/**
 * 檢視：專案頁「檢視」選單裡專案的那一組（照這裡的順序，新的接在最後），要刪除的列在後面。
 * 哪些檢視列得出來，用送出之後的藍圖算（和專案頁同一份規則）：被刪除的類型、狀態已經從條件裡拿掉。
 */
export function ViewsSection() {
  const { t } = useLingui();
  const editor = useSettingsEditor();
  const [isAdding, setIsAdding] = useState(false);
  const headingId = sectionHeadingId(editor.idPrefix, 'views');
  const addButtonId = `${editor.idPrefix}-add-view`;
  const removed = removedViews(editor.base, editor.draft);
  const { blueprint } = buildChangeSet(editor.base, 0, editor.draft, '');
  const listed = new Set(blueprintViewPresets(blueprint, null).map((preset) => preset.id));
  return (
    // 設定頁目前這個區塊是第一筆內容（docs/DESIGN.md 6.2）：給 scripts/ui-audit.js 量高度預算。
    <section className={styles.section} aria-labelledby={headingId} data-content-start>
      <div className={styles.sectionHeader}>
        <h2 id={headingId} tabIndex={-1} className={styles.sectionTitle}>
          <Trans context="設定頁的區塊名稱（名詞）">檢視</Trans>
        </h2>
        <p className={styles.sectionHint}>
          <Trans>專案頁「檢視」選單最前面那一組，成員都看得到、只能套用。每個人自己存的檢視不在這裡。「列給這些角色」決定選單列不列，不是權限。</Trans>
        </p>
      </div>
      {editor.draft.views.length > 0 ? (
        <ul className={styles.list} aria-label={t`檢視`}>
          {editor.draft.views.map((view) => (
            <ViewRow key={view.key} view={view} addButtonId={addButtonId} isUnlisted={!listed.has(blueprintViewId(view.key))} />
          ))}
        </ul>
      ) : (
        <p className={styles.note}><Trans>這個專案還沒有檢視。</Trans></p>
      )}
      {removed.length > 0 && (
        <ul className={styles.list} aria-label={t`要刪除的檢視`}>
          {removed.map((view) => (
            <RemovedViewRow key={view.key} view={view} />
          ))}
        </ul>
      )}
      {editor.canEdit && (
        <Button id={addButtonId} size="sm" className={styles.addButton} onClick={() => { setIsAdding(true); }}>
          <Icon name="add" />
          <Trans>新增檢視</Trans>
        </Button>
      )}
      {isAdding && <AddViewDialog onClose={() => { setIsAdding(false); }} />}
    </section>
  );
}
