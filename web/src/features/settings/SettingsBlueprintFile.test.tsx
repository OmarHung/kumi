import { screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { failure, signedInAs } from '../../test/api';
import { serveBlueprintImport } from '../../test/blueprintImport';
import { makeChangeSet, makeChangeSetDetail, serveChangeSet, serveChangeSets } from '../../test/changesets';
import { exampleOwner, smkDetail } from '../../test/fixtures';
import { serveItems } from '../../test/items';
import { archivedDetail } from '../../test/projects';
import { currentPath, renderApp } from '../../test/renderApp';

const YAML_TEXT = 'apiVersion: blueprint/v0\nkind: ProjectBlueprint\n';

function renderSettings(detail = smkDetail(), path = '/projects/SMK/settings/workflows') {
  signedInAs(exampleOwner, { details: [detail] });
  serveItems('SMK', []);
  serveChangeSets('SMK', []);
  return renderApp(path);
}

/** 打開設定頁；頁列上找不到「藍圖檔」選單就直接失敗（找不到是要被看見的問題，沒有選單的情境另外測）。 */
async function openSettings(detail = smkDetail(), path = '/projects/SMK/settings/workflows') {
  const view = renderSettings(detail, path);
  const menu = await screen.findByRole('button', { name: /藍圖檔/ });
  return { ...view, menu };
}

async function openMenu(user: UserEvent, trigger: HTMLElement) {
  await user.click(trigger);
  return screen.findByRole('menu', { name: '藍圖檔' });
}

describe('設定頁：匯出與匯入藍圖檔', () => {
  it('頁列有「藍圖檔」選單：匯出 YAML、匯出 JSON、從藍圖檔匯入', async () => {
    // Arrange
    const { user, menu } = await openSettings();

    // Act
    const items = within(await openMenu(user, menu)).getAllByRole('menuitem');

    // Assert
    expect(items.map((item) => item.textContent)).toEqual(['匯出 YAML', '匯出 JSON', '從藍圖檔匯入…']);
  });

  it('匯出 YAML 與 JSON 各下載對應格式的網址', async () => {
    // Arrange
    const downloads: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) {
      downloads.push({ href: new URL(this.href).pathname + new URL(this.href).search, download: this.download });
    });
    const { user, menu } = await openSettings();

    // Act
    await user.click(within(await openMenu(user, menu)).getByRole('menuitem', { name: '匯出 YAML' }));
    await user.click(menu);
    await user.click(within(await screen.findByRole('menu', { name: '藍圖檔' })).getByRole('menuitem', { name: '匯出 JSON' }));

    // Assert
    expect(downloads.map((entry) => entry.href)).toEqual([
      '/v1/projects/SMK/blueprint/export?format=yaml',
      '/v1/projects/SMK/blueprint/export?format=json',
    ]);
  });

  it('沒有 blueprint.read 時看不到設定頁，也就沒有「藍圖檔」選單', async () => {
    // Arrange
    const none = smkDetail({ myPermissions: ['item.read'] });

    // Act
    renderSettings(none);
    await screen.findByText('沒有權限看這個專案的設定');

    // Assert
    expect(screen.queryByRole('button', { name: /藍圖檔/ })).not.toBeInTheDocument();
  });

  it('沒有 blueprint.propose 時只剩匯出；封存的專案也不能匯入', async () => {
    // Arrange
    const readOnly = smkDetail({ myPermissions: ['item.read', 'blueprint.read'] });
    const first = await openSettings(readOnly);

    // Act
    const readOnlyItems = within(await openMenu(first.user, first.menu)).getAllByRole('menuitem').map((item) => item.textContent);
    first.unmount();
    const archived = await openSettings(archivedDetail(smkDetail()));
    const archivedItems = within(await openMenu(archived.user, archived.menu)).getAllByRole('menuitem').map((item) => item.textContent);

    // Assert
    expect(readOnlyItems).toEqual(['匯出 YAML', '匯出 JSON']);
    expect(archivedItems).toEqual(['匯出 YAML', '匯出 JSON']);
  });
});

describe('設定頁：從藍圖檔匯入', () => {
  async function openImportDialog(options: { readonly isDirty?: boolean } = {}) {
    const view = await openSettings(smkDetail(), options.isDirty === true ? '/projects/SMK/settings/fields' : undefined);
    if (options.isDirty === true) await view.user.click(await screen.findByRole('button', { name: '刪除「標籤」' }));
    await view.user.click(within(await openMenu(view.user, view.menu)).getByRole('menuitem', { name: '從藍圖檔匯入…' }));
    const dialog = await screen.findByRole('dialog', { name: '從藍圖檔匯入' });
    return { ...view, dialog };
  }

  async function pick(user: UserEvent, dialog: HTMLElement, name = 'next.yaml') {
    await user.upload(within(dialog).getByLabelText('藍圖檔的檔案'), new File([YAML_TEXT], name, { type: '' }));
    await within(dialog).findByText(name);
  }

  it('選檔後送出，帶檔案原文與格式、摘要，成功導到那份變更集的頁面', async () => {
    // Arrange
    const detail = makeChangeSetDetail(smkDetail().blueprint, { changeSet: makeChangeSet({ number: 9 }) });
    const received = serveBlueprintImport('SMK', detail);
    serveChangeSet('SMK', detail);
    const { user, dialog, router } = await openImportDialog();

    // Act
    await pick(user, dialog);
    await user.type(within(dialog).getByLabelText('摘要（選填）'), '依新流程調整');
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));

    // Assert
    await waitFor(() => {
      expect(currentPath(router)).toBe('/projects/SMK/changesets/9');
    });
    expect(received).toEqual([{ blueprint: { text: YAML_TEXT, format: 'yaml' }, summary: '依新流程調整' }]);
  });

  it('沒寫摘要就不送 summary', async () => {
    // Arrange
    const detail = makeChangeSetDetail(smkDetail().blueprint, { changeSet: makeChangeSet({ number: 9 }) });
    const received = serveBlueprintImport('SMK', detail);
    serveChangeSet('SMK', detail);
    const { user, dialog } = await openImportDialog();

    // Act
    await pick(user, dialog, 'next.json');
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));

    // Assert
    await waitFor(() => {
      expect(received).toEqual([{ blueprint: { text: YAML_TEXT, format: 'json' } }]);
    });
  });

  it('沒選檔案就送出：欄位旁邊說明、不送', async () => {
    // Arrange
    const received = serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint));
    const { user, dialog } = await openImportDialog();

    // Act
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));

    // Assert
    expect(within(dialog).getByRole('button', { name: /選擇檔案/ })).toHaveAccessibleDescription(/請選擇藍圖檔。/);
    expect(received).toHaveLength(0);
  });

  it('檔案有問題（changeset.invalid）時逐條列出路徑與訊息，換檔案就清掉', async () => {
    // Arrange
    serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint), () =>
      failure(422, 'changeset.invalid', '變更集沒有通過檢查。', [
        { code: 'blueprint.invalid', path: '/workflows/0/states', message: '至少要有一個狀態。' },
        { code: 'blueprint.invalid', path: '/fields/1/key', message: '欄位代號重複。' },
      ]),
    );
    const { user, dialog } = await openImportDialog();
    await pick(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));
    const alert = await within(dialog).findByRole('alert');
    const text = alert.textContent;
    await pick(user, dialog, 'again.yaml');

    // Assert
    expect(text).toContain('藍圖檔有 2 個問題');
    expect(text).toContain('/workflows/0/states');
    expect(text).toContain('欄位代號重複。');
    await waitFor(() => {
      expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('不是藍圖問題的失敗（例如沒有權限）顯示在表單上方', async () => {
    // Arrange
    serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint), () => failure(403, 'work.forbidden', '你的角色不能提出變更集。'));
    const { user, dialog } = await openImportDialog();
    await pick(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));

    // Assert
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('你的角色不能提出變更集。');
  });

  it('按「取消」關掉對話框，不送任何東西', async () => {
    // Arrange
    const received = serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint));
    const { user, dialog } = await openImportDialog();

    // Act
    await user.click(within(dialog).getByRole('button', { name: '取消' }));

    // Assert
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(received).toHaveLength(0);
  });

  describe('設定頁還有沒送出的修改時', () => {
    it('對話框先說清楚：以目前的版本為基準、只換結構、沒送出的修改不會一起送、離開時會捨棄；送出鈕寫明要捨棄', async () => {
      // Arrange & Act
      const { dialog } = await openImportDialog({ isDirty: true });

      // Assert
      expect(dialog).toHaveTextContent('匯入以專案目前的版本為基準，只換結構');
      expect(dialog).toHaveTextContent('設定頁上還沒送出的 1 項修改不會一起送出，離開時會被捨棄');
      expect(within(dialog).getByRole('button', { name: '捨棄修改並送出' })).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: '送出變更集' })).not.toBeInTheDocument();
    });

    it('草稿沒有修改時沒有這段說明，按鈕還是「送出變更集」', async () => {
      // Arrange & Act
      const { dialog } = await openImportDialog();

      // Assert
      expect(dialog).not.toHaveTextContent('不會一起送出');
      expect(within(dialog).getByRole('button', { name: '送出變更集' })).toBeInTheDocument();
    });

    it('確認送出之後直接到變更集的頁面：不再被「還有沒送出的修改」攔下，對話框也關了', async () => {
      // Arrange
      const detail = makeChangeSetDetail(smkDetail().blueprint, { changeSet: makeChangeSet({ number: 9 }) });
      const received = serveBlueprintImport('SMK', detail);
      serveChangeSet('SMK', detail);
      const { user, dialog, router } = await openImportDialog({ isDirty: true });
      await pick(user, dialog);

      // Act
      await user.click(within(dialog).getByRole('button', { name: '捨棄修改並送出' }));

      // Assert
      await waitFor(() => {
        expect(currentPath(router)).toBe('/projects/SMK/changesets/9');
      });
      expect(screen.queryByRole('dialog', { name: '還有沒送出的修改' })).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: '從藍圖檔匯入' })).not.toBeInTheDocument();
      expect(received).toHaveLength(1);
    });

    it('送出失敗時對話框留著、草稿的修改還在', async () => {
      // Arrange
      serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint), () => failure(403, 'work.forbidden', '你的角色不能提出變更集。'));
      const { user, dialog } = await openImportDialog({ isDirty: true });
      await pick(user, dialog);

      // Act
      await user.click(within(dialog).getByRole('button', { name: '捨棄修改並送出' }));
      await within(dialog).findByRole('alert');
      await user.click(within(dialog).getByRole('button', { name: '取消' }));

      // Assert
      expect(screen.getByText('還沒送出的修改：1 項')).toBeInTheDocument();
    });
  });

  it('成功送出之後不能再按一次：送出鈕不再可用（導頁還沒完成時也一樣）', async () => {
    // Arrange
    const detail = makeChangeSetDetail(smkDetail().blueprint, { changeSet: makeChangeSet({ number: 9 }) });
    const received = serveBlueprintImport('SMK', detail);
    serveChangeSet('SMK', detail);
    const { user, dialog, router } = await openImportDialog();
    await pick(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));
    await waitFor(() => {
      expect(currentPath(router)).toBe('/projects/SMK/changesets/9');
    });

    // Assert
    expect(received).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: '從藍圖檔匯入' })).not.toBeInTheDocument();
  });

  it('匯入摘要的問題（/summary）顯示在摘要欄位旁，不算藍圖檔的問題', async () => {
    // Arrange
    serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint), () =>
      failure(422, 'changeset.invalid', '變更集沒有通過檢查。', [{ code: 'changeset.summary_too_long', path: '/summary', message: '摘要太長了。' }]),
    );
    const { user, dialog } = await openImportDialog();
    await pick(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));

    // Assert
    await waitFor(() => {
      expect(within(dialog).getByLabelText('摘要（選填）')).toHaveAccessibleDescription(/摘要太長了。/);
    });
    expect(within(dialog).queryByText(/藍圖檔有 \d+ 個問題/)).not.toBeInTheDocument();
  });

  it('讀檔階段的問題（空路徑）列成「整份檔案」', async () => {
    // Arrange
    serveBlueprintImport('SMK', makeChangeSetDetail(smkDetail().blueprint), () =>
      failure(422, 'changeset.invalid', '變更集沒有通過檢查。', [{ code: 'document.empty', path: '', message: '文件是空的。' }]),
    );
    const { user, dialog } = await openImportDialog();
    await pick(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '送出變更集' }));

    // Assert
    const alert = await within(dialog).findByRole('alert');
    expect(within(alert).getByText('整份檔案')).toBeInTheDocument();
    expect(alert).toHaveTextContent('文件是空的。');
  });
});

describe('設定頁：窄螢幕的頁列', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('「藍圖檔」與「所有變更集」收成一顆「更多」，所有變更集在選單裡、點了導到變更集清單', async () => {
    // Arrange：兩顆有字的按鈕在 390px 會把標題擠成「設..」。
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 48rem)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const view = renderSettings();
    const trigger = await screen.findByRole('button', { name: '設定的更多動作' });

    // Act
    await view.user.click(trigger);
    const menu = await screen.findByRole('menu', { name: '設定的更多動作' });
    const labels = within(menu).getAllByRole('menuitem').map((item) => item.textContent);
    await view.user.click(within(menu).getByRole('menuitem', { name: '所有變更集' }));

    // Assert
    expect(labels).toEqual(['所有變更集', '匯出 YAML', '匯出 JSON', '從藍圖檔匯入…']);
    expect(screen.queryByRole('link', { name: '所有變更集' })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(currentPath(view.router)).toBe('/projects/SMK/changesets');
    });
  });
});
