import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { http } from 'msw';
import { failure, ok, signedInAs } from '../../test/api';
import { exampleMember, exampleOwner } from '../../test/fixtures';
import { currentPath, renderApp } from '../../test/renderApp';
import { server } from '../../test/server';
import { exampleSite, exampleSiteProject, serveSites } from '../../test/sites';

const GUEST = { ...exampleOwner, role: 'guest' as const };

function twoSites() {
  return [
    exampleSite({
      number: 1,
      name: '範例官網',
      url: 'https://www.example.com',
      projects: [exampleSiteProject({ key: 'WEB' }), exampleSiteProject({ key: 'APP', name: '應用程式' })],
    }),
    exampleSite({ number: 2, name: '範例商店', url: null }),
  ];
}

function openList(sites = twoSites(), options: Parameters<typeof serveSites>[1] = {}) {
  signedInAs(exampleOwner);
  const backend = serveSites(sites, options);
  return { backend, ...renderApp('/sites') };
}

describe('網站清單：看', () => {
  it('每一列有名稱（連到網站頁）、外部網址、連結的專案代號與最後更新的人', async () => {
    // Arrange
    openList();

    // Act
    const link = await screen.findByRole('link', { name: /範例官網/ });

    // Assert
    expect(link).toHaveAttribute('href', '/sites/1');
    const external = screen.getByRole('link', { name: 'https://www.example.com' });
    expect(external).toHaveAttribute('href', 'https://www.example.com');
    expect(external).toHaveAttribute('target', '_blank');
    expect(external).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByText(/WEB/)).toBeInTheDocument();
    expect(screen.getAllByText(/範例擁有者/).length).toBeGreaterThan(0);
  });

  it('搜尋只比對到說明的那一列，第二行帶「說明裡的」摘錄', async () => {
    // Arrange
    openList();
    server.use(
      http.get('/v1/sites', () =>
        ok([
          {
            number: 1,
            name: '範例官網',
            url: null,
            archivedAt: null,
            updatedAt: '2026-12-01T02:00:00Z',
            updatedBy: { personId: 'p-owner', displayName: '範例擁有者' },
            projects: [],
            snippet: '備援在 db01 上',
          },
        ]),
      ),
    );

    // Act
    const link = await screen.findByRole('link', { name: /範例官網/ });

    // Assert
    const row = link.closest('li');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('備援在 db01 上')).toBeInTheDocument();
  });

  it('預設不列封存的網站，勾「顯示已封存」才列、標「已封存」', async () => {
    // Arrange
    const archived = exampleSite({ number: 3, name: '舊官網', archivedAt: '2026-12-02T00:00:00Z' });
    const { user } = openList([...twoSites(), archived]);
    await screen.findByRole('link', { name: /範例官網/ });
    expect(screen.queryByText('舊官網')).not.toBeInTheDocument();

    // Act
    await user.click(screen.getByRole('checkbox', { name: '顯示已封存' }));

    // Assert
    const row = (await screen.findByRole('link', { name: /舊官網/ })).closest('li');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('已封存')).toBeInTheDocument();
  });

  it('搜尋框打字停下來才查，只剩符合的網站', async () => {
    // Arrange
    const { user } = openList();
    await screen.findByRole('link', { name: /範例商店/ });

    // Act
    await user.type(screen.getByRole('searchbox', { name: '搜尋網站' }), '官網');

    // Assert
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /範例商店/ })).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('link', { name: /範例官網/ })).toBeInTheDocument();
  });

  it('搜尋沒有符合的網站時說找不到，不是「還沒有網站」', async () => {
    // Arrange
    const { user } = openList();
    await screen.findByRole('link', { name: /範例商店/ });

    // Act
    await user.type(screen.getByRole('searchbox', { name: '搜尋網站' }), '不存在的字');

    // Assert
    expect(await screen.findByText('沒有符合的網站')).toBeInTheDocument();
    expect(screen.queryByText('還沒有網站')).not.toBeInTheDocument();
  });

  it('一個網站都沒有：空狀態說明這頁是做什麼的，並給「新增網站」', async () => {
    // Arrange
    openList([]);

    // Act
    const title = await screen.findByText('還沒有網站');

    // Assert
    expect(title).toBeInTheDocument();
    expect(screen.getByText(/每個網站一頁/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '新增網站' }).length).toBeGreaterThan(0);
  });

  it('讀不到清單時顯示錯誤與重試', async () => {
    // Arrange
    signedInAs(exampleOwner);
    server.use(http.get('/v1/sites', () => failure(500, 'server.error', '伺服器出錯了。')));

    // Act
    renderApp('/sites');

    // Assert
    expect(await screen.findByRole('button', { name: '重試' })).toBeInTheDocument();
  });

  it('訪客沒有「新增網站」', async () => {
    // Arrange
    signedInAs(GUEST);
    serveSites([], { asGuest: true });

    // Act
    renderApp('/sites');
    await screen.findByText('還沒有網站');

    // Assert
    expect(screen.queryByRole('button', { name: '新增網站' })).not.toBeInTheDocument();
  });

  it('一般成員也有「新增網站」', async () => {
    // Arrange
    signedInAs(exampleMember);
    serveSites(twoSites());

    // Act
    renderApp('/sites');

    // Assert
    expect(await screen.findByRole('button', { name: '新增網站' })).toBeInTheDocument();
  });
});

describe('網站清單：新增網站', () => {
  it('填名稱與網址、建立之後到新網站的頁面', async () => {
    // Arrange
    const { user, router, backend } = openList();
    await screen.findByRole('link', { name: /範例官網/ });

    // Act
    await user.click(screen.getByRole('button', { name: '新增網站' }));
    const dialog = await screen.findByRole('dialog', { name: '新增網站' });
    await user.type(within(dialog).getByRole('textbox', { name: '名稱' }), '新官網');
    await user.type(within(dialog).getByRole('textbox', { name: '網址' }), 'https://new.example.com');
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    await waitFor(() => {
      expect(currentPath(router)).toBe('/sites/3');
    });
    expect(backend.writes[0]?.body).toEqual({ name: '新官網', url: 'https://new.example.com' });
    expect(await screen.findByRole('heading', { level: 1, name: '新官網' })).toBeInTheDocument();
  });

  it('網址可以不填：只送名稱', async () => {
    // Arrange
    const { user, backend } = openList();
    await screen.findByRole('link', { name: /範例官網/ });

    // Act
    await user.click(screen.getByRole('button', { name: '新增網站' }));
    const dialog = await screen.findByRole('dialog', { name: '新增網站' });
    await user.type(within(dialog).getByRole('textbox', { name: '名稱' }), '只有名稱');
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    await waitFor(() => {
      expect(backend.writes).toHaveLength(1);
    });
    expect(backend.writes[0]?.body).toEqual({ name: '只有名稱' });
  });

  it('名稱沒填：欄位旁說要填，不送請求', async () => {
    // Arrange
    const { user, backend } = openList();
    await screen.findByRole('link', { name: /範例官網/ });

    // Act
    await user.click(screen.getByRole('button', { name: '新增網站' }));
    const dialog = await screen.findByRole('dialog', { name: '新增網站' });
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    expect(await within(dialog).findByText('請輸入網站名稱。')).toBeInTheDocument();
    expect(backend.writes).toHaveLength(0);
  });

  it('409 同名：錯誤掛在名稱欄位上，對話框留著', async () => {
    // Arrange
    const { user } = openList();
    await screen.findByRole('link', { name: /範例官網/ });

    // Act
    await user.click(screen.getByRole('button', { name: '新增網站' }));
    const dialog = await screen.findByRole('dialog', { name: '新增網站' });
    await user.type(within(dialog).getByRole('textbox', { name: '名稱' }), '範例官網');
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    const name = within(dialog).getByRole('textbox', { name: '名稱' });
    expect(await within(dialog).findByText('已經有同名的網站。')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
  });

  it('422 網址不合格：錯誤掛在網址欄位上', async () => {
    // Arrange
    const { user, backend } = openList();
    await screen.findByRole('link', { name: /範例官網/ });
    backend.rejectNext({ status: 422, code: 'site.url_invalid', message: '網址要是 http 或 https 開頭。', path: 'url' });

    // Act
    await user.click(screen.getByRole('button', { name: '新增網站' }));
    const dialog = await screen.findByRole('dialog', { name: '新增網站' });
    await user.type(within(dialog).getByRole('textbox', { name: '名稱' }), '壞網址');
    await user.type(within(dialog).getByRole('textbox', { name: '網址' }), 'ftp://x');
    await user.click(within(dialog).getByRole('button', { name: '建立' }));

    // Assert
    expect(await within(dialog).findByText('網址要是 http 或 https 開頭。')).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: '網址' })).toHaveAttribute('aria-invalid', 'true');
  });
});
