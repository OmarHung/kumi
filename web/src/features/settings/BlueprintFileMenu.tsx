import { useState } from 'react';
import { blueprintExportUrl } from '../../api/projects';
import type { ProjectDetail } from '../../api/types';
import { Button } from '../../components/Button/Button';
import { Icon } from '../../components/Icon/Icon';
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
          { key: 'yaml', label: '匯出 YAML', icon: 'fileDocument', onSelect: () => { downloadFromUrl(blueprintExportUrl(key, 'yaml')); } },
          { key: 'json', label: '匯出 JSON', icon: 'fileDocument', onSelect: () => { downloadFromUrl(blueprintExportUrl(key, 'json')); } },
        ] satisfies readonly MenuItem[]
      : []),
    ...(canImport ? [{ key: 'import', label: '從藍圖檔匯入…', icon: 'upload', startsGroup: true, onSelect: onImport } satisfies MenuItem] : []),
  ];
}

interface BlueprintFileMenuProps {
  readonly detail: ProjectDetail;
  /** 設定頁草稿裡還沒送出的修改有幾項（匯入對話框要提醒這些不會一起送）。 */
  readonly unsentChangeCount: number;
  readonly onImported: (changeSetNumber: number) => void;
}

/**
 * 設定頁頁列的「藍圖檔」：匯出（YAML、JSON，和 `kumi blueprint export` 同一份格式，可以再匯入）與從藍圖檔匯入。
 * 沒有任何一項（沒有對應的權限）時不畫。
 */
export function BlueprintFileMenu({ detail, unsentChangeCount, onImported }: BlueprintFileMenuProps) {
  const [isImporting, setIsImporting] = useState(false);
  const items = menuItems(detail, () => { setIsImporting(true); });
  if (items.length === 0) return null;
  return (
    <>
      <Menu
        menuLabel="藍圖檔"
        align="end"
        items={items}
        renderTrigger={(trigger) => (
          <Button {...trigger}>
            藍圖檔
            <Icon name="chevronDown" />
          </Button>
        )}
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
