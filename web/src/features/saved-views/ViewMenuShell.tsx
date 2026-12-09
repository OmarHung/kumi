import { useLingui } from '@lingui/react/macro';
import type { SavedView, SavedViewLayout } from '../../api/types';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { Menu } from '../../components/Menu/Menu';
import type { AppliableView, useViewActionsFor } from './useViewActions';
import { ViewDialogs } from './ViewDialogs';
import { viewMenuItems } from './viewMenuItems';

interface ViewMenuShellProps {
  /** 專案的檢視（藍圖裡寫的）：列在最前面，只能套用。「我的工作」沒有。 */
  readonly presets?: readonly AppliableView[];
  readonly views: readonly SavedView[];
  readonly currentLayout: SavedViewLayout;
  /** 目前的版面與條件是不是這個檢視。 */
  readonly matches: (view: AppliableView) => boolean;
  readonly hasConditions: boolean;
  /** 另存時名稱的預設。 */
  readonly suggestedName: string;
  readonly actions: ReturnType<typeof useViewActionsFor>;
}

/**
 * 「檢視」按鈕、選單與對話框，專案與「我的工作」共用：兩邊只差檢視從哪來、怎麼比對、怎麼套用，那些由呼叫端算好傳進來。
 * 按鈕看得到的字永遠是「檢視」：寬度不隨狀態變，工具列上它後面的控制項不會被推著動；目前是哪一個檢視，
 * 在選單裡打勾（menuitemradio），報讀軟體在按鈕上也聽得到。
 */
export function ViewMenuShell({ presets = [], views, currentLayout, matches, hasConditions, suggestedName, actions }: ViewMenuShellProps) {
  const { t } = useLingui();
  const matched = views.find(matches);
  // 自己的檢視和專案的檢視條件一樣時算自己的：那一個才有「重新命名」「刪除」可以做。
  const matchedPreset = matched === undefined ? presets.find(matches) : undefined;
  const currentName = (matched ?? matchedPreset)?.name;
  const stale = matched === undefined ? views.find((view) => view.id === actions.appliedId) : undefined;
  const items = viewMenuItems({
    presets,
    matchedPreset,
    views,
    matched,
    stale,
    currentLayout,
    hasConditions,
    onApply: actions.apply,
    onUpdate: actions.updateToCurrent,
    onSave: () => { actions.setDialog({ kind: 'save' }); },
    onRename: (view) => { actions.setDialog({ kind: 'rename', view }); },
    onDelete: (view) => { actions.setDialog({ kind: 'delete', view }); },
  });
  return (
    <>
      <Menu
        menuLabel={t({ message: '檢視', context: '選單與按鈕的名稱（名詞）' })}
        renderTrigger={(trigger) => (
          <Button {...trigger} size="sm">
            <span>{t({ message: '檢視', context: '選單與按鈕的名稱（名詞）' })}</span>
            {currentName !== undefined && <span className="visually-hidden">{t`，目前是「${currentName}」`}</span>}
            <Icon name="chevronDown" />
          </Button>
        )}
        items={items}
      />
      <ViewDialogs
        dialog={actions.dialog}
        mutations={actions.mutations}
        suggestedName={suggestedName}
        onSave={actions.save}
        onRename={actions.rename}
        onDelete={actions.remove}
        onRetryUpdate={actions.updateToCurrent}
        onClose={actions.close}
      />
    </>
  );
}
