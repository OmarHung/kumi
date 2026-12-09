import { t } from '@lingui/core/macro';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { blueprintExportUrl } from '../../api/projects';
import type { ProjectDetail } from '../../api/types';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
import { IconButton } from '../../components/IconButton/IconButton';
import { Menu, type MenuItem } from '../../components/Menu/Menu';
import { downloadFromUrl } from '../blueprint-file/downloadFromUrl';
import { ImportBlueprintDialog } from './ImportBlueprintDialog';

/** 依權限與封存狀態排出項目：匯出要 blueprint.read，匯入要 blueprint.propose 而且專案沒有封存。 */
function menuItems(detail: ProjectDetail, onImport: () => void): readonly MenuItem[] {
  const key = detail.project.key;
  const has = (permission: ProjectDetail['myPermissions'][number]) => detail.myPermissions.includes(permission);
  const canImport = has('blueprint.propose') && detail.project.archivedAt === null;
  return [
    ...(has('blueprint.read')
      ? [
          { key: 'yaml', label: t`匯出 YAML`, icon: 'fileDocument', onSelect: () => { downloadFromUrl(blueprintExportUrl(key, 'yaml')); } },
          { key: 'json', label: t`匯出 JSON`, icon: 'fileDocument', onSelect: () => { downloadFromUrl(blueprintExportUrl(key, 'json')); } },
        ] satisfies readonly MenuItem[]
      : []),
    ...(canImport ? [{ key: 'import', label: t`從藍圖檔匯入…`, icon: 'upload', startsGroup: true, onSelect: onImport } satisfies MenuItem] : []),
  ];
}

interface BlueprintFileMenuProps {
  readonly detail: ProjectDetail;
  /**
   * 窄螢幕：「所有變更集」也收進來，觸發鈕換成「更多」圖示鈕。
   * 兩顆有字的按鈕在 390px 把頁列的標題擠成「設..」（2026-11-30 實測），收成一顆圖示鈕標題才放得下。
   */
  readonly changeSetsLink?: string;
  /** 設定頁草稿裡還沒送出的修改有幾項（匯入對話框要提醒這些不會一起送）。 */
  readonly unsentChangeCount: number;
  readonly onImported: (changeSetNumber: number) => void;
}

/**
 * 設定頁頁列的「藍圖檔」：匯出（YAML、JSON，和 `kumi blueprint export` 同一份格式，可以再匯入）與從藍圖檔匯入。
 * 沒有任何一項（沒有對應的權限）時不畫。
 */
export function BlueprintFileMenu({ detail, changeSetsLink, unsentChangeCount, onImported }: BlueprintFileMenuProps) {
  const [isImporting, setIsImporting] = useState(false);
  const navigate = useNavigate();
  const fileItems = menuItems(detail, () => { setIsImporting(true); });
  const items: readonly MenuItem[] =
    changeSetsLink === undefined
      ? fileItems
      : [
          { key: 'changesets', label: t`所有變更集`, icon: 'table', onSelect: () => { void navigate(changeSetsLink); } },
          ...fileItems.map((item, index) => (index === 0 ? { ...item, startsGroup: true } : item)),
        ];
  if (items.length === 0) return null;
  return (
    <>
      <Menu
        menuLabel={changeSetsLink === undefined ? t`藍圖檔` : t`設定的更多動作`}
        align="end"
        items={items}
        renderTrigger={(trigger) =>
          changeSetsLink === undefined ? (
            <Button {...trigger}>
              {t`藍圖檔`}
              <Icon name="chevronDown" />
            </Button>
          ) : (
            <IconButton {...trigger} icon="more" label={t`設定的更多動作`} />
          )
        }
      />
      {isImporting && (
        <ImportBlueprintDialog
          projectKey={detail.project.key}
          unsentChangeCount={unsentChangeCount}
          onImported={onImported}
          onClose={() => { setIsImporting(false); }}
        />
      )}
    </>
  );
}
