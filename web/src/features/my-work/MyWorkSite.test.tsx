import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { ok, signedInAs } from '../../test/api';
import { agyDetail, exampleOwner, smkDetail } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';
import { server } from '../../test/server';
import { exampleSite, serveSites } from '../../test/sites';

const SITES = [
  exampleSite({ number: 3, name: '範例官網' }),
  exampleSite({ number: 5, name: '舊官網', archivedAt: '2026-12-01T00:00:00Z' }),
];

// signedInAs 會把網站的讀取端點設成空的：serveSites 要在它之後呼叫，後蓋的才算。
function arrange(sites = SITES) {
  signedInAs(exampleOwner, { details: [smkDetail(), agyDetail()] });
  serveSites(sites);
  const requests: URL[] = [];
  server.use(
    http.get('/v1/items', ({ request }) => {
      requests.push(new URL(request.url));
      return ok({ items: [], nextCursor: null });
    }),
  );
  return requests;
}

async function openMore(user: ReturnType<typeof renderApp>['user']): Promise<HTMLElement> {
  const bar = await screen.findByRole('group', { name: '篩選項目' });
  await user.click(await within(bar).findByRole('button', { name: /^更多條件/ }));
  return screen.findByRole('dialog', { name: '更多條件' });
}

function lastParams(requests: readonly URL[]): URLSearchParams {
  return requests.at(-1)?.searchParams ?? new URLSearchParams();
}

describe('我的工作的網站篩選', () => {
  it('選項：所有網站，再來是每一個（封存的標「已封存」）；選了就送 site、網址帶 site', async () => {
    // Arrange
    const requests = arrange();
    const { user, router } = renderApp('/my-work');
    const more = await openMore(user);

    // Act
    const select = await within(more).findByRole('combobox', { name: '網站' });
    const options = await openOptions(user, select);
    expect(options.map((option) => option.textContent)).toEqual(['所有網站', '範例官網', '舊官網（已封存）']);
    await chooseOption(user, select, '範例官網');

    // Assert
    await waitFor(() => { expect(lastParams(requests).get('site')).toBe('3'); });
    expect(new URLSearchParams(router.state.location.search).get('site')).toBe('3');
  });

  it('網址指到看不到的網站：等網站清單載入之後拿掉條件，一次都不送帶 site 的請求', async () => {
    // Arrange
    const requests = arrange();

    // Act
    renderApp('/my-work?site=99');

    // Assert
    // 清單還沒載入時先送的話，後端對看不到的網站回 422，表格會先閃一下錯誤。
    await screen.findByRole('group', { name: '篩選項目' });
    await waitFor(() => { expect(requests.length).toBeGreaterThan(0); });
    expect(requests.every((url) => !url.searchParams.has('site'))).toBe(true);
  });

  it('組織沒有任何網站：篩選裡沒有「網站」', async () => {
    // Arrange
    arrange([]);
    const { user } = renderApp('/my-work');

    // Act
    const more = await openMore(user);

    // Assert
    await within(more).findByRole('combobox', { name: '專案' });
    expect(within(more).queryByRole('combobox', { name: '網站' })).not.toBeInTheDocument();
  });
});
