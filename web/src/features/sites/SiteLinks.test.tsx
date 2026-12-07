import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { agyProject, exampleOwner, smkProject } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';
import { exampleSite, exampleSiteItem, exampleSiteProject, serveSites } from '../../test/sites';

function openSite(site = exampleSite(), options: Parameters<typeof serveSites>[1] = {}) {
  signedInAs(exampleOwner, { projects: [smkProject, agyProject] });
  const backend = serveSites([site], options);
  return { backend, ...renderApp(`/sites/${String(site.number)}`) };
}

/** 側欄也列專案，所以專案區的內容一律限在這一區裡找。 */
async function projectsRegion() {
  return within(await screen.findByRole('region', { name: '專案' }));
}

const KNOWN_PROJECTS = [
  exampleSiteProject({ key: 'SMK', name: '冒煙測試' }),
  exampleSiteProject({ key: 'AGY', name: '接案測試' }),
];

describe('網站頁：專案', () => {
  it('列出連結的專案：代號、名稱連到專案頁，封存的標「已封存」', async () => {
    // Arrange / Act
    openSite(
      exampleSite({
        projects: [exampleSiteProject({ key: 'WEB', name: '官網改版' }), exampleSiteProject({ key: 'OLD', name: '舊案子', isArchived: true })],
      }),
    );

    // Assert
    const link = await (await projectsRegion()).findByRole('link', { name: /WEB.*官網改版/ });
    expect(link).toHaveAttribute('href', '/projects/WEB');
    const archivedRow = (await projectsRegion()).getByRole('link', { name: /OLD.*舊案子/ }).closest('li') as HTMLElement;
    expect(within(archivedRow).getByText('已封存')).toBeInTheDocument();
  });

  it('沒有連結任何專案：說明可以從專案的資訊頁或這裡連過來', async () => {
    // Arrange / Act
    openSite();

    // Assert
    expect(await screen.findByText('還沒有連結的專案。')).toBeInTheDocument();
  });

  it('只有 canUnlink 的專案有「取消連結」，按了就拿掉', async () => {
    // Arrange
    const { user, backend } = openSite(
      exampleSite({
        projects: [exampleSiteProject({ key: 'WEB' }), exampleSiteProject({ key: 'APP', name: '應用程式', canUnlink: false })],
      }),
    );
    await (await projectsRegion()).findByRole('link', { name: /WEB/ });
    expect(screen.queryByRole('button', { name: '取消連結專案 APP' })).not.toBeInTheDocument();

    // Act
    await user.click(screen.getByRole('button', { name: '取消連結專案 WEB' }));

    // Assert
    await waitFor(() => {
      expect(within(screen.getByRole('region', { name: '專案' })).queryByRole('link', { name: /WEB/ })).not.toBeInTheDocument();
    });
    expect(backend.writes[0]?.url.pathname).toBe('/v1/sites/1/projects/WEB');
    expect((await projectsRegion()).getByRole('link', { name: /APP/ })).toBeInTheDocument();
  });

  it('「連結專案」列出看得到、還沒連的專案，選了就連上', async () => {
    // Arrange
    const { user, backend } = openSite(exampleSite({ projects: [exampleSiteProject({ key: 'SMK', name: '冒煙測試' })] }), {
      projects: KNOWN_PROJECTS,
    });
    const picker = await screen.findByRole('combobox', { name: '連結專案' });

    // Act
    const options = await openOptions(user, picker);
    expect(options.map((option) => option.dataset.value)).toEqual(['AGY']);
    await chooseOption(user, picker, 'AGY 接案測試');

    // Assert
    expect(await (await projectsRegion()).findByRole('link', { name: /AGY.*接案測試/ })).toBeInTheDocument();
    expect(backend.writes[0]?.body).toEqual({ projectKey: 'AGY' });
  });

  it('連結失敗 403：說要有這個專案的管理權限，請專案管理者連', async () => {
    // Arrange
    const { user, backend } = openSite(exampleSite(), { projects: KNOWN_PROJECTS });
    const picker = await screen.findByRole('combobox', { name: '連結專案' });
    backend.rejectNext({ status: 403, code: 'knowledge.forbidden', message: '沒有權限。' });

    // Act
    await chooseOption(user, picker, 'SMK 冒煙測試');

    // Assert
    expect(await screen.findByText('要有這個專案的管理權限才能連結，請專案管理者連。')).toBeInTheDocument();
    expect((await projectsRegion()).queryByRole('link', { name: /SMK/ })).not.toBeInTheDocument();
  });

  it('連結失敗的其他原因：照伺服器的訊息說', async () => {
    // Arrange
    const { user, backend } = openSite(exampleSite(), { projects: KNOWN_PROJECTS });
    const picker = await screen.findByRole('combobox', { name: '連結專案' });
    backend.rejectNext({ status: 409, code: 'site.link_limit_reached', message: '一個網站最多連 200 個專案。' });

    // Act
    await chooseOption(user, picker, 'SMK 冒煙測試');

    // Assert
    expect(await screen.findByText('一個網站最多連 200 個專案。')).toBeInTheDocument();
  });
});

describe('網站頁：項目', () => {
  it('列出連結的項目：編號與標題連到項目頁、狀態、負責人、最後更新', async () => {
    // Arrange / Act
    openSite(exampleSite({ items: [exampleSiteItem()], itemCount: 1 }));

    // Assert
    const link = await screen.findByRole('link', { name: /MNT-7.*更新外掛/ });
    expect(link).toHaveAttribute('href', '/projects/MNT/items/MNT-7');
    const row = link.closest('li') as HTMLElement;
    expect(within(row).getByText('等客戶')).toBeInTheDocument();
    expect(within(row).getByText('王小明')).toBeInTheDocument();
  });

  it('沒有項目：說明可以在項目的「網站」欄連過來', async () => {
    // Arrange / Act
    openSite();

    // Assert
    expect(await screen.findByText(/在項目的「網站」欄連過來/)).toBeInTheDocument();
  });

  it('只有 canUnlink 的項目有「取消連結」，按了就拿掉', async () => {
    // Arrange
    const { user, backend } = openSite(
      exampleSite({
        items: [exampleSiteItem(), exampleSiteItem({ key: 'MNT-8', title: '看不到改的', canUnlink: false })],
        itemCount: 2,
      }),
    );
    await screen.findByRole('link', { name: /MNT-7/ });
    expect(screen.queryByRole('button', { name: '取消連結項目 MNT-8' })).not.toBeInTheDocument();

    // Act
    await user.click(screen.getByRole('button', { name: '取消連結項目 MNT-7' }));

    // Assert
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: /MNT-7/ })).not.toBeInTheDocument();
    });
    expect(backend.writes[0]?.url.pathname).toBe('/v1/sites/1/items/MNT-7');
  });

  it('看得到的項目比列出的多：寫「共 N 個，列出最近更新的 50 個」', async () => {
    // Arrange / Act
    openSite(exampleSite({ items: [exampleSiteItem()], itemCount: 73 }));

    // Assert
    expect(await screen.findByText('共 73 個，列出最近更新的 50 個。')).toBeInTheDocument();
  });

  it('列出的就是全部時不多說', async () => {
    // Arrange / Act
    openSite(exampleSite({ items: [exampleSiteItem()], itemCount: 1 }));

    // Assert
    await screen.findByRole('link', { name: /MNT-7/ });
    expect(screen.queryByText(/列出最近更新的/)).not.toBeInTheDocument();
  });

  it('取消連結失敗：說原因，項目還在', async () => {
    // Arrange
    const { user, backend } = openSite(exampleSite({ items: [exampleSiteItem()], itemCount: 1 }));
    await screen.findByRole('link', { name: /MNT-7/ });
    backend.rejectNext({ status: 403, code: 'knowledge.forbidden', message: '沒有權限取消這個連結。' });

    // Act
    await user.click(screen.getByRole('button', { name: '取消連結項目 MNT-7' }));

    // Assert
    expect(await screen.findByText('沒有權限取消這個連結。')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /MNT-7/ })).toBeInTheDocument();
  });
});

describe('網站頁：取消連結之後的焦點與封存', () => {
  it('取消連結專案之後焦點移到前一個專案的取消連結，沒有了就移到「連結專案」', async () => {
    // Arrange
    const { user } = openSite(
      exampleSite({ projects: [exampleSiteProject({ key: 'SMK', name: '冒煙測試' }), exampleSiteProject({ key: 'AGY', name: '接案測試' })] }),
    );
    const region = await projectsRegion();
    await region.findByRole('link', { name: /SMK/ });

    // Act / Assert
    await user.click(region.getByRole('button', { name: '取消連結專案 AGY' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(region.getByRole('button', { name: '取消連結專案 SMK' }));
    });
    await user.click(region.getByRole('button', { name: '取消連結專案 SMK' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(region.getByRole('combobox', { name: '連結專案' }));
    });
  });

  it('取消連結項目之後焦點移到另一個項目的取消連結，最後一個移到「項目」標題', async () => {
    // Arrange
    const { user } = openSite(exampleSite({ items: [exampleSiteItem(), exampleSiteItem({ key: 'MNT-8', title: '第二個' })], itemCount: 2 }));
    await screen.findByRole('link', { name: /MNT-7/ });
    const region = within(screen.getByRole('region', { name: '項目' }));

    // Act / Assert
    await user.click(region.getByRole('button', { name: '取消連結項目 MNT-7' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(region.getByRole('button', { name: '取消連結項目 MNT-8' }));
    });
    await user.click(region.getByRole('button', { name: '取消連結項目 MNT-8' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(region.getByRole('heading', { name: '項目' }));
    });
  });

  it('網站封存了（409 site.archived）：連結專案與取消連結項目都顯示原因', async () => {
    // Arrange
    const { user, backend } = openSite(exampleSite({ items: [exampleSiteItem()], itemCount: 1 }), { projects: KNOWN_PROJECTS });
    const archived = { status: 409, code: 'site.archived', message: '這個網站已經封存，只能看。' } as const;
    await screen.findByRole('link', { name: /MNT-7/ });

    // Act
    backend.rejectNext(archived);
    await chooseOption(user, await screen.findByRole('combobox', { name: '連結專案' }), 'SMK 冒煙測試');
    expect(await screen.findByText('這個網站已經封存，只能看。')).toBeInTheDocument();
    backend.rejectNext(archived);
    await user.click(screen.getByRole('button', { name: '取消連結項目 MNT-7' }));

    // Assert
    await waitFor(() => {
      expect(screen.getAllByText('這個網站已經封存，只能看。').length).toBeGreaterThan(0);
    });
    expect(screen.getByRole('link', { name: /MNT-7/ })).toBeInTheDocument();
  });
});
