import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { exampleMember, exampleOwner } from '../../test/fixtures';
import { currentPath, renderApp } from '../../test/renderApp';
import { exampleSite, exampleSiteItem, exampleSiteProject, serveSites } from '../../test/sites';

const ARCHIVED_AT = '2026-12-02T00:00:00Z';

function openSite(site = exampleSite(), options: Parameters<typeof serveSites>[1] = {}) {
  signedInAs(exampleOwner);
  const backend = serveSites([site], options);
  return { backend, ...renderApp(`/sites/${String(site.number)}`) };
}

async function chooseMenuItem(user: ReturnType<typeof renderApp>['user'], name: string) {
  await user.click(await screen.findByRole('button', { name: '網站的動作' }));
  await user.click(await screen.findByRole('menuitem', { name }));
}

describe('網站頁：看', () => {
  it('頁列是「網站 › 名稱」，名稱下面是外部網址，頂端寫最後更新的人與時間', async () => {
    // Arrange / Act
    openSite();

    // Assert
    expect(await screen.findByRole('heading', { level: 1, name: '範例官網' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: '位置' })).getByRole('link', { name: '網站' })).toHaveAttribute('href', '/sites');
    const url = screen.getByRole('link', { name: 'https://www.example.com' });
    expect(url).toHaveAttribute('target', '_blank');
    expect(screen.getByText(/最後更新：範例擁有者・/)).toBeInTheDocument();
  });

  it('沒有網址時不畫網址', async () => {
    // Arrange / Act
    openSite(exampleSite({ url: null }));

    // Assert
    await screen.findByRole('heading', { level: 1, name: '範例官網' });
    expect(screen.queryByRole('link', { name: /https?:/ })).not.toBeInTheDocument();
  });

  it('找不到的網站：說找不到，附回清單的連結', async () => {
    // Arrange
    signedInAs(exampleOwner);
    serveSites([]);

    // Act
    renderApp('/sites/99');

    // Assert
    expect(await screen.findByText('找不到這個網站')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '回到網站清單' })).toHaveAttribute('href', '/sites');
  });

  it('訪客直接打網址：顯示找不到', async () => {
    // Arrange
    signedInAs({ ...exampleMember, role: 'guest' });
    serveSites([exampleSite()], { asGuest: true });

    // Act
    renderApp('/sites/1');

    // Assert
    expect(await screen.findByText('找不到這個網站')).toBeInTheDocument();
  });

  it('封存的提示和說明、專案、項目放在同一欄', async () => {
    // Arrange / Act
    openSite(exampleSite({ archivedAt: ARCHIVED_AT }));

    // Assert
    const notice = await screen.findByText('這個網站已經封存：只能看，連結只能取消。');
    const heading = await screen.findByRole('heading', { name: '專案' });
    const column = heading.closest('section')?.parentElement;
    expect(column?.contains(notice)).toBe(true);
  });

  it('不是數字的編號一律當作找不到，不送請求', async () => {
    // Arrange
    signedInAs(exampleOwner);
    const backend = serveSites([exampleSite()]);

    // Act
    renderApp('/sites/abc');

    // Assert
    expect(await screen.findByText('找不到這個網站')).toBeInTheDocument();
    expect(backend.writes).toHaveLength(0);
  });
});

describe('網站頁：改名稱與網址、封存', () => {
  it('「⋯」選單的「改名稱與網址」：對話框預設是目前的值，儲存後頁面換新的', async () => {
    // Arrange
    const { user, backend } = openSite();
    await screen.findByRole('heading', { level: 1, name: '範例官網' });

    // Act
    await chooseMenuItem(user, '改名稱與網址');
    const dialog = await screen.findByRole('dialog', { name: '改名稱與網址' });
    const name = within(dialog).getByRole('textbox', { name: '名稱' });
    expect(name).toHaveValue('範例官網');
    expect(within(dialog).getByRole('textbox', { name: '網址' })).toHaveValue('https://www.example.com');
    await user.clear(name);
    await user.type(name, '改過的官網');
    await user.click(within(dialog).getByRole('button', { name: '儲存' }));

    // Assert
    expect(await screen.findByRole('heading', { level: 1, name: '改過的官網' })).toBeInTheDocument();
    expect(backend.writes[0]?.body).toEqual({ name: '改過的官網' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('清空網址就是把網址清掉（送 null）', async () => {
    // Arrange
    const { user, backend } = openSite();
    await screen.findByRole('heading', { level: 1, name: '範例官網' });

    // Act
    await chooseMenuItem(user, '改名稱與網址');
    const dialog = await screen.findByRole('dialog', { name: '改名稱與網址' });
    await user.clear(within(dialog).getByRole('textbox', { name: '網址' }));
    await user.click(within(dialog).getByRole('button', { name: '儲存' }));

    // Assert
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'https://www.example.com' })).not.toBeInTheDocument();
    });
    expect(backend.writes[0]?.body).toEqual({ url: null });
  });

  it('什麼都沒改就儲存：直接關上，不送請求', async () => {
    // Arrange
    const { user, backend } = openSite();
    await screen.findByRole('heading', { level: 1, name: '範例官網' });

    // Act
    await chooseMenuItem(user, '改名稱與網址');
    const dialog = await screen.findByRole('dialog', { name: '改名稱與網址' });
    await user.click(within(dialog).getByRole('button', { name: '儲存' }));

    // Assert
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(backend.writes).toHaveLength(0);
  });

  it('改名撞到別的網站的名稱：409 掛在名稱欄位上', async () => {
    // Arrange
    const { user, backend } = openSite();
    await screen.findByRole('heading', { level: 1, name: '範例官網' });
    backend.rejectNext({ status: 409, code: 'site.name_taken', message: '已經有同名的網站。', path: 'name' });

    // Act
    await chooseMenuItem(user, '改名稱與網址');
    const dialog = await screen.findByRole('dialog', { name: '改名稱與網址' });
    const name = within(dialog).getByRole('textbox', { name: '名稱' });
    await user.type(name, '2');
    await user.click(within(dialog).getByRole('button', { name: '儲存' }));

    // Assert
    expect(await within(dialog).findByText('已經有同名的網站。')).toBeInTheDocument();
  });

  it('封存：頁面上方出現提示，編輯都關掉，只留取消封存', async () => {
    // Arrange
    const { user } = openSite(
      exampleSite({ description: '## 主機\n- 在這裡', descriptionRevision: 1, projects: [exampleSiteProject()] }),
    );
    await screen.findByRole('heading', { level: 1, name: '範例官網' });
    expect(screen.getByRole('button', { name: '編輯網站說明' })).toBeInTheDocument();

    // Act
    await chooseMenuItem(user, '封存');

    // Assert
    expect(await screen.findByText(/這個網站已經封存/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '編輯網站說明' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '連結專案' })).not.toBeInTheDocument();
    expect(screen.getByText('已封存')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '網站的動作' }));
    expect(await screen.findByRole('menuitem', { name: '取消封存' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: '改名稱與網址' })).not.toBeInTheDocument();
  });

  it('封存的網站：提示旁的「取消封存」讓編輯回來', async () => {
    // Arrange
    const { user } = openSite(exampleSite({ archivedAt: ARCHIVED_AT, description: '內容', descriptionRevision: 1 }));
    const notice = (await screen.findByText(/這個網站已經封存/)).closest('[data-tone]') as HTMLElement;

    // Act
    await user.click(within(notice).getByRole('button', { name: '取消封存' }));

    // Assert
    expect(await screen.findByRole('button', { name: '編輯網站說明' })).toBeInTheDocument();
    expect(screen.queryByText(/這個網站已經封存/)).not.toBeInTheDocument();
  });

  it('封存的網站仍能取消連結有權限的專案與項目', async () => {
    // Arrange
    openSite(
      exampleSite({
        archivedAt: ARCHIVED_AT,
        projects: [exampleSiteProject({ key: 'WEB' })],
        items: [exampleSiteItem()],
        itemCount: 1,
      }),
    );

    // Act / Assert
    expect(await screen.findByRole('button', { name: '取消連結專案 WEB' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '取消連結項目 MNT-7' })).toBeInTheDocument();
  });

  it('麵包屑的「網站」回到清單', async () => {
    // Arrange
    const { user, router } = openSite();
    await screen.findByRole('heading', { level: 1, name: '範例官網' });

    // Act
    await user.click(within(screen.getByRole('navigation', { name: '位置' })).getByRole('link', { name: '網站' }));

    // Assert
    await waitFor(() => {
      expect(currentPath(router)).toBe('/sites');
    });
  });
});

describe('網站頁：一般成員', () => {
  it('一般成員也能改名稱與網址', async () => {
    // Arrange
    signedInAs(exampleMember);
    serveSites([exampleSite()]);
    const { user } = renderApp('/sites/1');
    await screen.findByRole('heading', { level: 1, name: '範例官網' });

    // Act
    await user.click(screen.getByRole('button', { name: '網站的動作' }));

    // Assert
    expect(await screen.findByRole('menuitem', { name: '改名稱與網址' })).toBeInTheDocument();
  });
});
