import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { failure, signedInAs } from '../../test/api';
import { exampleOwner, smkDetail, smkItem } from '../../test/fixtures';
import { serveItems } from '../../test/items';
import { queryKeys } from '../../api/queryKeys';
import { renderApp } from '../../test/renderApp';
import { server } from '../../test/server';
import { exampleSite, exampleSiteItem, serveSites } from '../../test/sites';

const SITES = [
  exampleSite({ number: 3, name: '範例官網', items: [exampleSiteItem({ key: 'SMK-1', projectKey: 'SMK' })] }),
  exampleSite({
    number: 5,
    name: '舊官網',
    archivedAt: '2026-12-01T00:00:00Z',
    items: [exampleSiteItem({ key: 'SMK-1', projectKey: 'SMK' }), exampleSiteItem({ key: 'MNT-7', projectKey: 'MNT' })],
  }),
];

async function openTable(sites = SITES) {
  signedInAs(exampleOwner, { details: [smkDetail()] });
  const fake = serveSites(sites);
  serveItems('SMK', [smkItem({ number: 1, title: '首頁設計稿' }), smkItem({ number: 2, title: '聯絡表單' })]);
  const view = renderApp('/projects/SMK');
  const table = await screen.findByRole('table', { name: '項目' });
  return { ...view, table, fake };
}

async function showSiteColumn(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: '顯示的欄位' }));
  const group = screen.getByRole('group', { name: '顯示的欄位' });
  await user.click(await within(group).findByRole('checkbox', { name: '網站' }));
}

describe('表格的「網站」欄', () => {
  it('預設不顯示，也不查資料；從「顯示的欄位」打開才查', async () => {
    // Arrange
    let reads = 0;
    const { user, table } = await openTable();
    server.use(
      http.get('/v1/projects/SMK/item-sites', () => {
        reads += 1;
        return failure(500, 'x', 'x');
      }),
    );
    await within(table).findByRole('row', { name: /首頁設計稿/ });
    expect(within(table).queryByRole('columnheader', { name: '網站' })).not.toBeInTheDocument();
    expect(reads).toBe(0);

    // Act
    await user.click(screen.getByRole('button', { name: '顯示的欄位' }));
    await user.click(await within(screen.getByRole('group', { name: '顯示的欄位' })).findByRole('checkbox', { name: '網站' }));

    // Assert
    expect(within(table).getByRole('columnheader', { name: '網站' })).toBeInTheDocument();
    await waitFor(() => { expect(reads).toBeGreaterThan(0); });
  });

  it('格子是網站名稱的連結（連到網站頁），好幾個用頓號接、封存的標「已封存」，沒連的空著', async () => {
    // Arrange
    const { user, table } = await openTable();

    // Act
    await showSiteColumn(user);

    // Assert
    const linked = await within(table).findByRole('row', { name: /首頁設計稿/ });
    expect(await within(linked).findByRole('link', { name: '範例官網' })).toHaveAttribute('href', '/sites/3');
    expect(within(linked).getByRole('link', { name: '舊官網' })).toHaveAttribute('href', '/sites/5');
    expect(linked).toHaveTextContent('範例官網、舊官網（已封存）');
    // 欄寬放不下時後面的網站整個被省略號吃掉，完整的一串在 title（docs/DESIGN.md 第 3 節的截斷）
    expect(within(linked).getByTitle('範例官網、舊官網（已封存）')).toBeInTheDocument();
    const plain = within(table).getByRole('row', { name: /聯絡表單/ });
    expect(within(plain).queryByRole('link', { name: '範例官網' })).not.toBeInTheDocument();
  });

  it('讀取失敗：這一欄是空的，表格照常', async () => {
    // Arrange
    const { user, table } = await openTable();
    server.use(http.get('/v1/projects/SMK/item-sites', () => failure(500, 'server.error', '壞了')));

    // Act
    await showSiteColumn(user);

    // Assert
    const row = await within(table).findByRole('row', { name: /首頁設計稿/ });
    expect(within(table).getByRole('columnheader', { name: '網站' })).toBeInTheDocument();
    expect(within(row).queryByRole('link', { name: '範例官網' })).not.toBeInTheDocument();
    // 讀不到不等於沒有：不唸「沒有網站」。
    expect(row).not.toHaveTextContent('沒有網站');
  });

  it('組織沒有任何網站：「顯示的欄位」裡沒有這一欄', async () => {
    // Arrange
    const { user, queryClient } = await openTable([]);
    // 網站清單回來之前本來就沒有這一欄：等它回來再看，才驗得到「回來之後也沒有」。
    await waitFor(() => { expect(queryClient.getQueryState(queryKeys.siteList({ archived: true }))?.status).toBe('success'); });

    // Act
    await user.click(await screen.findByRole('button', { name: '顯示的欄位' }));

    // Assert
    const group = screen.getByRole('group', { name: '顯示的欄位' });
    expect(within(group).queryByRole('checkbox', { name: '網站' })).not.toBeInTheDocument();
  });
});
