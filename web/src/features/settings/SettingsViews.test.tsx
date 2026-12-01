import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ProjectDetail } from '../../api/types';
import { signedInAs } from '../../test/api';
import { agencyFullBlueprint } from '../../test/blueprints';
import { captureProposals, serveChangeSets } from '../../test/changesets';
import { agyDetail, exampleOwner } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { chooseOption } from '../../test/select';

async function openViews(detail: ProjectDetail = agyDetail({ blueprint: agencyFullBlueprint })) {
  signedInAs(exampleOwner, { details: [detail] });
  serveChangeSets(detail.project.key, []);
  const proposals = captureProposals(detail);
  const view = renderApp(`/projects/${detail.project.key}/settings/views`);
  await screen.findByRole('heading', { level: 2, name: '檢視' });
  const preview = async () => {
    await view.user.click(screen.getByRole('button', { name: '預覽變更' }));
    await waitFor(() => {
      expect(proposals).toHaveLength(1);
    });
    const [proposal] = proposals;
    if (proposal === undefined) throw new Error('沒有送出變更集。');
    return proposal.body;
  };
  return { ...view, preview };
}

function rowOf(name: string): HTMLElement {
  const row = within(screen.getByRole('list', { name: '檢視' }))
    .getAllByRole('listitem')
    .find((item) => within(item).queryByDisplayValue(name) !== null);
  if (row === undefined) throw new Error(`找不到檢視「${name}」那一列`);
  return row;
}

describe('設定頁：檢視', () => {
  it('分頁上有「檢視」，列出藍圖裡的檢視：名稱、key、版面', async () => {
    // Arrange & Act
    await openViews();

    // Assert
    expect(within(screen.getByRole('navigation', { name: '設定的區塊' })).getByRole('link', { name: '檢視' })).toHaveAttribute('aria-current', 'page');
    const board = rowOf('進度看板');
    expect(within(board).getByText('progress_board')).toBeInTheDocument();
    expect(within(board).getByRole('combobox', { name: '檢視「進度看板」的版面' })).toHaveTextContent('看板');
    expect(within(board).getByRole('combobox', { name: '檢視「進度看板」依什麼分欄' })).toHaveTextContent('狀態');
    expect(within(rowOf('給客戶看')).getByRole('combobox', { name: '檢視「給客戶看」的排序' })).toHaveTextContent('不排序');
  });

  it('改名稱、排序、類型與列給誰：那一列標「已修改」，送出的檢視照改的，其他的檢視不動', async () => {
    // Arrange
    const { user, preview } = await openViews();
    const row = rowOf('給客戶看');

    // Act
    await user.clear(within(row).getByRole('textbox', { name: '檢視「給客戶看」的名稱' }));
    await user.type(within(row).getByRole('textbox', { name: '檢視「給客戶看」的名稱' }), '客戶清單');
    await chooseOption(user, within(row).getByRole('combobox', { name: '檢視「給客戶看」的排序' }), '到期日');
    await chooseOption(user, within(row).getByRole('combobox', { name: '檢視「給客戶看」排序的方向' }), '遞減');
    await user.click(within(within(row).getByRole('group', { name: /的類型（/ })).getByRole('checkbox', { name: '需求變更單' }));
    await user.click(within(within(row).getByRole('group', { name: /列給這些角色/ })).getByRole('checkbox', { name: '專案經理' }));
    const isMarked = within(row).queryByText('已修改') !== null;
    const body = await preview();

    // Assert
    expect(isMarked).toBe(true);
    const [board, client] = body.blueprint.views ?? [];
    expect(board).toEqual(agencyFullBlueprint.views?.[0]);
    expect(client).toMatchObject({
      key: 'client_view',
      name: '客戶清單',
      sort: [{ field: 'due_date', direction: 'desc' }],
      filter: { itemTypes: ['requirement'] },
      visibleTo: ['client'],
    });
  });

  it('新增檢視：加在最後、標「新增」，送出時帶著；看板篩了狀態時說明專案頁列不出來', async () => {
    // Arrange
    const { user, preview } = await openViews();

    // Act
    await user.click(screen.getByRole('button', { name: '新增檢視' }));
    const dialog = screen.getByRole('dialog', { name: '新增檢視' });
    await user.type(within(dialog).getByLabelText('名稱'), 'Dev Board');
    await chooseOption(user, within(dialog).getByRole('combobox', { name: '版面' }), '看板');
    await user.click(within(dialog).getByRole('button', { name: '加入' }));
    const row = rowOf('Dev Board');
    const hasNoteBefore = within(row).queryByText(/不會列在「檢視」選單裡/) !== null;
    await user.click(within(within(row).getByRole('group', { name: /的狀態（/ })).getByRole('checkbox', { name: '開發' }));
    // 送出之後會換到預覽頁：列上的東西先記下來。
    const shown = { hasBadge: within(row).queryByText('新增') !== null, hasNote: within(row).queryByText(/不會列在「檢視」選單裡/) !== null };
    const body = await preview();

    // Assert
    expect(hasNoteBefore).toBe(false);
    expect(shown).toEqual({ hasBadge: true, hasNote: true });
    expect(body.blueprint.views?.at(-1)).toEqual({ key: 'dev_board', name: 'Dev Board', type: 'board', filter: { states: ['developing'] } });
  });

  it('刪除檢視換到「要刪除」那一列、可以復原；送出時不帶它', async () => {
    // Arrange
    const { user, preview } = await openViews();

    // Act
    await user.click(screen.getByRole('button', { name: '刪除檢視「進度看板」' }));
    const removed = screen.getByRole('list', { name: '要刪除的檢視' });
    const restore = within(removed).getByRole('button', { name: '復原檢視「進度看板」' });
    const shown = { hasFocus: document.activeElement === restore, hasBadge: within(removed).queryByText('要刪除') !== null };
    const body = await preview();

    // Assert
    expect(shown).toEqual({ hasFocus: true, hasBadge: true });
    expect(body.blueprint.views?.map((view) => view.key)).toEqual(['client_view']);
  });

  it('沒有修改設定權限的人只看得到內容，沒有輸入框與按鈕', async () => {
    // Arrange & Act
    await openViews(agyDetail({ blueprint: agencyFullBlueprint, myPermissions: ['item.read', 'blueprint.read'] }));

    // Assert
    const list = screen.getByRole('list', { name: '檢視' });
    expect(within(list).getByText('進度看板')).toBeInTheDocument();
    expect(within(list).getByText('看板，依狀態分欄')).toBeInTheDocument();
    expect(within(list).getByText('列給：專案經理、客戶')).toBeInTheDocument();
    expect(within(list).queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '新增檢視' })).not.toBeInTheDocument();
  });
});
