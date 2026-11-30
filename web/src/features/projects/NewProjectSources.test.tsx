import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { delay, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../api/types';
import { failure, ok, signedInAs } from '../../test/api';
import { blueprintInvalid, serveBlueprintPreview } from '../../test/blueprintImport';
import { exampleOwner, webProject } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { chooseOption } from '../../test/select';
import { server } from '../../test/server';

const created: Project = { ...webProject, id: '0190a000-0000-7000-8000-0000000000c1', key: 'SHOP', name: '購物車改版' };
const archived: Project = { ...webProject, id: '0190a000-0000-7000-8000-0000000000c2', key: 'OLD', name: '舊官網', archivedAt: '2026-11-01T00:00:00Z' };

const YAML_TEXT = 'apiVersion: blueprint/v0\nkind: ProjectBlueprint\n';

async function openDialog() {
  signedInAs(exampleOwner, { projects: [webProject, archived] });
  const view = renderApp('/projects');
  await view.user.click(await screen.findByRole('button', { name: '新增專案' }));
  const dialog = await screen.findByRole('dialog', { name: '新增專案' });
  await waitFor(() => {
    expect(within(dialog).getByRole('combobox', { name: '模板' })).toHaveTextContent('接案專案');
  });
  return { ...view, dialog };
}

function startPoint(dialog: HTMLElement) {
  return within(dialog).getByRole('group', { name: '起點' });
}

async function chooseSource(user: UserEvent, dialog: HTMLElement, label: string) {
  await user.click(within(startPoint(dialog)).getByRole('button', { name: label }));
}

async function pickBlueprint(user: UserEvent, dialog: HTMLElement, name: string, content: BlobPart = YAML_TEXT) {
  await user.upload(within(dialog).getByLabelText('藍圖檔的檔案'), new File([content], name, { type: '' }));
}

async function fillIdentity(user: UserEvent, dialog: HTMLElement) {
  await user.type(within(dialog).getByLabelText('代號'), 'shop');
  await user.type(within(dialog).getByLabelText('名稱'), '購物車改版');
}

function capturePost() {
  const received = vi.fn<(body: unknown) => void>();
  server.use(
    http.post('/v1/projects', async ({ request }) => {
      received(await request.json());
      return ok(created, 201);
    }),
  );
  return received;
}

describe('新增專案：起點', () => {
  it('預設是模板，三種起點可以切換，切到別種時模板的欄位與範例勾選消失', async () => {
    // Arrange
    const { user, dialog } = await openDialog();
    const group = startPoint(dialog);

    // Act
    const pressedAtStart = within(group).getByRole('button', { pressed: true }).textContent;
    await chooseSource(user, dialog, '藍圖檔');

    // Assert
    expect(pressedAtStart).toBe('模板');
    expect(within(group).getAllByRole('button').map((button) => button.textContent)).toEqual(['模板', '藍圖檔', '複製專案']);
    expect(within(dialog).queryByRole('combobox', { name: '模板' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox', { name: /附上範例項目/ })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /選擇檔案/ })).toBeInTheDocument();
    await chooseSource(user, dialog, '複製專案');
    expect(within(dialog).getByRole('combobox', { name: '來源專案' })).toBeInTheDocument();
    await chooseSource(user, dialog, '模板');
    expect(within(dialog).getByRole('checkbox', { name: /附上範例項目/ })).toBeInTheDocument();
  });

  it('選了藍圖檔就預覽，成功時畫出流程與欄位；送出只帶藍圖檔、格式照副檔名', async () => {
    // Arrange
    const previews = serveBlueprintPreview();
    const received = capturePost();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'support.yml');
    const preview = await within(dialog).findByText('嚴重度');
    await fillIdentity(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    expect(dialog).toHaveTextContent('工單：');
    expect(dialog).toHaveTextContent('處理中');
    expect(preview).toBeInTheDocument();
    expect(within(dialog).getByText('support.yml')).toBeInTheDocument();
    expect(previews).toEqual([{ blueprint: { text: YAML_TEXT, format: 'yaml' } }]);
    await waitFor(() => {
      expect(received).toHaveBeenCalledWith({
        key: 'SHOP',
        name: '購物車改版',
        blueprint: { text: YAML_TEXT, format: 'yaml' },
      });
    });
  });

  it('.json 的檔案格式是 json', async () => {
    // Arrange
    const previews = serveBlueprintPreview();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'support.json', '{}');

    // Assert
    await waitFor(() => {
      expect(previews).toEqual([{ blueprint: { text: '{}', format: 'json' } }]);
    });
  });

  it('不認得的副檔名不送預覽，說明可以選哪些', async () => {
    // Arrange
    const previews = serveBlueprintPreview();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    // 瀏覽器的選檔框會依 accept 過濾，但拖進來或「所有檔案」仍可能選到別的副檔名：這裡關掉 user-event 的過濾。
    await userEvent.setup({ applyAccept: false }).upload(within(dialog).getByLabelText('藍圖檔的檔案'), new File(['x'], 'notes.txt', { type: 'text/plain' }));

    // Assert
    expect(await within(dialog).findByText('只能選 .yaml、.yml 或 .json 的藍圖檔。')).toBeInTheDocument();
    expect(previews).toHaveLength(0);
  });

  it('藍圖檔有問題時逐條列出路徑與訊息，超過 5 條先收起來，可以展開', async () => {
    // Arrange
    const issues = Array.from({ length: 7 }, (_, index) => ({ path: `/workflows/${String(index)}/key`, message: `第 ${String(index)} 個流程的代號重複。` }));
    serveBlueprintPreview(() => blueprintInvalid(issues));
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'bad.yaml');
    const alert = await within(dialog).findByRole('alert');
    const collapsed = within(alert).getAllByRole('listitem').length;
    await user.click(within(alert).getByRole('button', { name: '顯示全部 7 個' }));

    // Assert
    expect(alert).toHaveTextContent('藍圖檔有 7 個問題');
    expect(collapsed).toBe(5);
    expect(within(alert).getAllByRole('listitem')).toHaveLength(7);
    expect(within(alert).getByText('/workflows/6/key')).toBeInTheDocument();
    expect(within(alert).getByText('第 6 個流程的代號重複。')).toBeInTheDocument();
  });

  it('讀檔階段的問題（路徑是空字串）列成「整份檔案」', async () => {
    // Arrange
    serveBlueprintPreview(() => blueprintInvalid([{ path: '', message: 'YAML 語法錯誤，在第 2 行第 1 欄。' }]));
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'broken.yaml');

    // Assert
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('藍圖檔有 1 個問題');
    expect(within(alert).getByText('整份檔案')).toBeInTheDocument();
    expect(alert).toHaveTextContent('YAML 語法錯誤，在第 2 行第 1 欄。');
  });

  it('預覽讀取中時，選檔按鈕的 aria-describedby 不指到不存在的 id', async () => {
    // Arrange
    server.use(http.post('/v1/projects/blueprint-preview', async () => { await delay('infinite'); return new Response(); }));
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');
    const missingIds = (button: HTMLElement) => (button.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '' && document.getElementById(id) === null);

    // Act
    await pickBlueprint(user, dialog, 'a.yaml');
    await within(dialog).findAllByText('正在讀取藍圖…');

    // Assert
    expect(missingIds(within(dialog).getByRole('button', { name: /換一個檔案/ }))).toEqual([]);
  });

  it('預覽失敗時，選檔按鈕的 aria-describedby 不指到不存在的 id', async () => {
    // Arrange
    serveBlueprintPreview(() => blueprintInvalid([{ path: '/x', message: '壞掉了。' }]));
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'a.yaml');
    await within(dialog).findByRole('alert');

    // Assert
    const ids = (within(dialog).getByRole('button', { name: /換一個檔案/ }).getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids.filter((id) => id !== '' && document.getElementById(id) === null)).toEqual([]);
  });

  it('預覽成功後視窗重新取得焦點：不重問、預覽不被換成讀取中', async () => {
    // Arrange
    const previews = serveBlueprintPreview();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');
    await pickBlueprint(user, dialog, 'a.yaml');
    await within(dialog).findByText('嚴重度');

    // Act
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));

    // Assert
    expect(within(dialog).queryByText('正在讀取藍圖…')).not.toBeInTheDocument();
    expect(within(dialog).getByText('嚴重度')).toBeInTheDocument();
    expect(previews).toHaveLength(1);
  });

  it('不是 UTF-8 的檔案：說明請另存成 UTF-8，不送預覽', async () => {
    // Arrange
    const previews = serveBlueprintPreview();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'big5.yaml', new Uint8Array([0xa4, 0xa4, 0xa4, 0xe5]));

    // Assert
    expect(await within(dialog).findByText('檔案不是 UTF-8 文字，請另存成 UTF-8 再選一次。')).toBeInTheDocument();
    expect(previews).toHaveLength(0);
  });

  it('藍圖檔的問題不是藍圖的問題時（例如沒有權限）顯示一則說明', async () => {
    // Arrange
    serveBlueprintPreview(() => failure(403, 'work.forbidden', '只有組織管理員能開專案。'));
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');

    // Act
    await pickBlueprint(user, dialog, 'a.yaml');

    // Assert
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('只有組織管理員能開專案。');
  });

  it('還沒選藍圖檔就送出：在欄位旁邊說明、焦點在選檔按鈕、不送', async () => {
    // Arrange
    const received = capturePost();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '藍圖檔');
    await fillIdentity(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    const pick = within(dialog).getByRole('button', { name: /選擇檔案/ });
    expect(pick).toHaveAccessibleDescription(/請選擇藍圖檔。/);
    expect(pick).toHaveFocus();
    expect(received).not.toHaveBeenCalled();
  });

  it('複製專案：專案下拉標出已封存的，選了就預覽，送出只帶 copyFrom', async () => {
    // Arrange
    const previews = serveBlueprintPreview();
    const received = capturePost();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '複製專案');
    const select = within(dialog).getByRole('combobox', { name: '來源專案' });

    // Act
    const labels = await openLabels(user, select);
    await user.keyboard('{Escape}');
    await chooseOption(user, select, 'OLD');
    await within(dialog).findByText('嚴重度');
    await fillIdentity(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    expect(labels).toEqual(['官網改版（WEB）', '舊官網（OLD）・已封存']);
    expect(previews).toEqual([{ copyFrom: 'OLD' }]);
    await waitFor(() => {
      expect(received).toHaveBeenCalledWith({ key: 'SHOP', name: '購物車改版', copyFrom: 'OLD' });
    });
  });

  it('沒選來源專案就送出：欄位旁邊說明、不送', async () => {
    // Arrange
    const received = capturePost();
    const { user, dialog } = await openDialog();
    await chooseSource(user, dialog, '複製專案');
    await fillIdentity(user, dialog);

    // Act
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    expect(within(dialog).getByRole('combobox', { name: '來源專案' })).toHaveAccessibleDescription(/請選擇要複製的專案。/);
    expect(received).not.toHaveBeenCalled();
  });

  it('模板送出時帶 template 與 includeExamples，不帶別種來源', async () => {
    // Arrange
    const received = capturePost();
    const { user, dialog } = await openDialog();

    // Act
    await fillIdentity(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    await waitFor(() => {
      expect(received).toHaveBeenCalledWith({ key: 'SHOP', name: '購物車改版', template: 'agency_project', includeExamples: false });
    });
  });

  it('切到藍圖檔再切回模板：勾過的範例不會帶到藍圖檔的請求', async () => {
    // Arrange
    serveBlueprintPreview();
    const received = capturePost();
    const { user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole('checkbox', { name: /附上範例項目/ }));

    // Act
    await chooseSource(user, dialog, '藍圖檔');
    await pickBlueprint(user, dialog, 'a.yaml');
    await within(dialog).findByText('嚴重度');
    await fillIdentity(user, dialog);
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    await waitFor(() => {
      expect(received).toHaveBeenCalledOnce();
    });
    expect(received.mock.calls[0]?.[0]).not.toHaveProperty('includeExamples');
  });
});

async function openLabels(user: UserEvent, select: HTMLElement): Promise<readonly (string | null)[]> {
  await user.click(select);
  const options = await screen.findAllByRole('option');
  return options.map((option) => option.textContent);
}

describe('新增專案：來源的錯誤對到欄位', () => {
  async function submitWithFailure(kind: string, response: ReturnType<typeof failure>) {
    serveBlueprintPreview();
    const view = await openDialog();
    server.use(http.post('/v1/projects', () => response));
    if (kind === 'blueprint') {
      await chooseSource(view.user, view.dialog, '藍圖檔');
      await pickBlueprint(view.user, view.dialog, 'a.yaml');
      await within(view.dialog).findByText('嚴重度');
    } else if (kind === 'copy') {
      await chooseSource(view.user, view.dialog, '複製專案');
      await chooseOption(view.user, within(view.dialog).getByRole('combobox', { name: '來源專案' }), 'WEB');
      await within(view.dialog).findByText('嚴重度');
    }
    await fillIdentity(view.user, view.dialog);
    await view.user.click(within(view.dialog).getByRole('button', { name: '建立' }));
    return view;
  }

  it('project.copy_source_not_found 顯示在來源專案欄位', async () => {
    // Arrange & Act
    const { dialog } = await submitWithFailure('copy', failure(422, 'project.copy_source_not_found', '找不到來源專案。', [
      { code: 'project.copy_source_not_found', path: 'copyFrom', message: '找不到要複製的專案，或你不能看它的藍圖。' },
    ]));

    // Assert
    const select = within(dialog).getByRole('combobox', { name: '來源專案' });
    await waitFor(() => {
      expect(select).toHaveAccessibleDescription(/找不到要複製的專案/);
    });
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('project.source_required 的 source 錯誤落在目前選的來源上', async () => {
    // Arrange & Act
    const { dialog } = await submitWithFailure('template', failure(422, 'project.source_required', '要選一種來源。', [
      { code: 'project.source_required', path: 'source', message: '請選一種來源。' },
    ]));

    // Assert
    await waitFor(() => {
      expect(within(dialog).getByRole('combobox', { name: '模板' })).toHaveAccessibleDescription(/請選一種來源。/);
    });
  });

  it('送出時才發現的讀檔問題（空路徑）也列成「整份檔案」，代號的問題照樣對到代號欄位', async () => {
    // Arrange & Act
    const { dialog } = await submitWithFailure('blueprint', blueprintInvalid(
      [{ path: '', message: '文件是空的。' }],
      [{ code: 'project.key_taken', path: 'key', message: 'SHOP 已經有專案在用了。' }],
    ));

    // Assert
    expect(await within(dialog).findByText('整份檔案')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByLabelText('代號')).toHaveAccessibleDescription(/SHOP 已經有專案在用了。/);
    });
  });

  it('project.blueprint_invalid：以 / 開頭的 path 逐條列出，代號的問題照樣對到代號欄位', async () => {
    // Arrange & Act
    const { dialog } = await submitWithFailure('blueprint', blueprintInvalid(
      [{ path: '/blueprint/itemTypes/0/workflow', message: '流程不存在。' }],
      [{ code: 'project.key_taken', path: 'key', message: 'SHOP 已經有專案在用了。' }],
    ));

    // Assert
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('/blueprint/itemTypes/0/workflow');
    expect(alert).toHaveTextContent('流程不存在。');
    await waitFor(() => {
      expect(within(dialog).getByLabelText('代號')).toHaveAccessibleDescription(/SHOP 已經有專案在用了。/);
    });
  });

  it('換檔案之後清掉上一次送出留下的問題', async () => {
    // Arrange
    const { user, dialog } = await submitWithFailure('blueprint', blueprintInvalid([{ path: '/x', message: '壞掉了。' }]));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('/x');

    // Act
    await pickBlueprint(user, dialog, 'b.yaml');

    // Assert
    await waitFor(() => {
      expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
