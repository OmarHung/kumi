import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { agyDetailWithoutFieldFilters, agyItem, exampleOwner } from '../../test/fixtures';
import { serveItems } from '../../test/items';
import { queryKeys } from '../../api/queryKeys';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';
import { exampleSite, serveSites } from '../../test/sites';

const SITES = [
  exampleSite({ number: 3, name: '範例官網' }),
  exampleSite({ number: 5, name: '舊官網', archivedAt: '2026-12-01T00:00:00Z' }),
];

interface Options {
  readonly sites?: typeof SITES;
  readonly asGuest?: boolean;
}

// signedInAs 會把網站的讀取端點設成空的：serveSites 要在它之後呼叫，後蓋的才算。
async function openAgy(path = '/projects/AGY', { sites = SITES, asGuest = false }: Options = {}) {
  signedInAs(exampleOwner, { details: [agyDetailWithoutFieldFilters()] });
  serveSites(sites, { asGuest });
  const requests = serveItems('AGY', [agyItem({ number: 1, title: '官網需求' })]);
  const view = renderApp(path);
  await screen.findByRole('table', { name: '項目' });
  return { ...view, requests, filters: screen.getByRole('group', { name: '篩選項目' }) };
}

/** 網站和週期、里程碑一樣收在「更多條件」的浮層裡：打開它，回傳浮層。 */
async function openMore(user: ReturnType<typeof renderApp>['user'], filters: HTMLElement): Promise<HTMLElement> {
  await user.click(await within(filters).findByRole('button', { name: /^更多條件/ }));
  return screen.findByRole('dialog', { name: '更多條件' });
}

function lastParams(requests: readonly URL[]): URLSearchParams {
  return requests.at(-1)?.searchParams ?? new URLSearchParams();
}

describe('表格的網站篩選', () => {
  it('選項：所有網站，再來是每一個，沒封存的在前、封存的標「已封存」', async () => {
    // Arrange
    const { user, filters } = await openAgy();

    // Act
    const more = await openMore(user, filters);
    const options = await openOptions(user, await within(more).findByRole('combobox', { name: '網站' }));

    // Assert
    expect(options.map((option) => option.textContent)).toEqual(['所有網站', '範例官網', '舊官網（已封存）']);
  });

  it('選了網站：網址帶 site、清單的請求帶 site，「更多條件」算進數字；選回「所有網站」就拿掉', async () => {
    // Arrange
    const { user, filters, requests, router } = await openAgy();
    const more = await openMore(user, filters);

    // Act
    await chooseOption(user, await within(more).findByRole('combobox', { name: '網站' }), '範例官網');

    // Assert
    await waitFor(() => { expect(lastParams(requests).get('site')).toBe('3'); });
    expect(new URLSearchParams(router.state.location.search).get('site')).toBe('3');
    // 和週期、里程碑一樣只在「更多條件」的數字裡，表格上方不多一列（選了不推動版面）。
    expect(within(filters).getByRole('button', { name: /^更多條件/ })).toHaveTextContent('1');
    expect(screen.queryByRole('list', { name: '其他條件' })).not.toBeInTheDocument();

    // Act
    await chooseOption(user, within(more).getByRole('combobox', { name: '網站' }), '所有網站');

    // Assert
    // 沒有網站條件的清單還在快取裡，不一定再送請求：看網址。
    await waitFor(() => { expect(new URLSearchParams(router.state.location.search).has('site')).toBe(false); });
  });

  it('網址指到封存的網站：照樣篩，選單寫「已封存」', async () => {
    // Arrange
    const { user, filters, requests } = await openAgy('/projects/AGY?site=5');

    // Act
    const more = await openMore(user, filters);

    // Assert
    expect(await within(more).findByRole('combobox', { name: '網站' })).toHaveTextContent('舊官網（已封存）');
    await waitFor(() => { expect(lastParams(requests).get('site')).toBe('5'); });
  });

  it('網址指到看不到的網站：等網站清單載入之後拿掉條件，一次都不送帶 site 的請求', async () => {
    // Arrange / Act
    const { requests } = await openAgy('/projects/AGY?site=99');

    // Assert
    // 清單還沒載入時先送的話，後端對看不到的網站回 422，表格會先閃一下錯誤。
    await waitFor(() => { expect(requests.length).toBeGreaterThan(0); });
    expect(requests.every((url) => !url.searchParams.has('site'))).toBe(true);
  });

  it('組織沒有任何網站：篩選裡沒有「網站」', async () => {
    // Arrange
    const { filters, queryClient } = await openAgy('/projects/AGY', { sites: [] });

    // Act
    // 網站清單回來之前本來就沒有「網站」：等它回來再看，才驗得到「回來之後也沒有」。
    await waitFor(() => { expect(queryClient.getQueryState(queryKeys.siteList({ archived: true }))?.status).toBe('success'); });

    // Assert
    expect(within(filters).queryByRole('button', { name: /更多條件/ })).not.toBeInTheDocument();
    expect(within(filters).queryByRole('combobox', { name: '網站' })).not.toBeInTheDocument();
  });

  it('訪客看不到網站：網址上的條件拿掉，篩選裡沒有「網站」', async () => {
    // Arrange / Act
    const { requests, filters } = await openAgy('/projects/AGY?site=3', { asGuest: true });

    // Assert
    expect(requests.every((url) => !url.searchParams.has('site'))).toBe(true);
    expect(within(filters).queryByRole('combobox', { name: '網站' })).not.toBeInTheDocument();
  });
});
