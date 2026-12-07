import { act, screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { serveActivity, showAllActivity, created } from '../../test/activity';
import { failure, signedInAs } from '../../test/api';
import { exampleMember, exampleOwner, smkDetail, smkItem } from '../../test/fixtures';
import { detailOf, serveItem } from '../../test/items';
import { archivedDetail } from '../../test/projects';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';
import { server } from '../../test/server';
import { exampleSite, exampleSiteItem, serveSites } from '../../test/sites';

// signedInAs 會把網站的讀取端點設成空的：它要在 serveSites 之前呼叫，後蓋的才算。所以預設的登入放在 beforeEach，要換人或專案的測試自己先 signIn。
beforeEach(() => {
  showAllActivity();
  signIn();
});

const LINKED = exampleSiteItem({ key: 'SMK-7', projectKey: 'SMK' });

interface Options {
  readonly detail?: ReturnType<typeof smkDetail>;
  readonly user?: typeof exampleOwner;
}

function signIn({ detail = smkDetail(), user = exampleOwner }: Options = {}) {
  signedInAs(user, { details: [detail] });
}

function openItem() {
  const item = detailOf(smkItem({ number: 7, title: '首頁設計稿' }), '說明');
  serveItem(item);
  serveActivity(item.key, [created()]);
  return renderApp('/projects/SMK/items/SMK-7');
}

async function fieldsPanel() {
  const fields = await screen.findByRole('region', { name: '欄位' });
  await within(fields).findByText('狀態');
  return fields;
}

describe('項目的「網站」列：顯示條件', () => {
  it('沒連任何網站、組織也沒有可連的網站：不顯示這一列', async () => {
    // Arrange
    serveSites([exampleSite({ archivedAt: '2026-12-01T00:00:00Z' })]);

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).queryByText('網站')).not.toBeInTheDocument();
  });

  it('沒連、但組織有沒封存的網站：顯示，有「連結網站」', async () => {
    // Arrange
    serveSites([exampleSite({ name: '範例官網' })]);

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).getByText('網站')).toBeInTheDocument();
    expect(within(fields).getByRole('combobox', { name: '連結網站' })).toBeInTheDocument();
  });

  it('連了網站：標籤的名稱連到網站頁，封存的標「已封存」（即使沒有別的可連）', async () => {
    // Arrange
    serveSites([
      exampleSite({ number: 1, name: '範例官網', items: [LINKED], itemCount: 1 }),
      exampleSite({ number: 2, name: '舊活動站', archivedAt: '2026-12-01T00:00:00Z', items: [LINKED], itemCount: 1 }),
    ]);

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).getByRole('link', { name: '範例官網' })).toHaveAttribute('href', '/sites/1');
    expect(within(fields).getByRole('link', { name: '舊活動站' })).toHaveAttribute('href', '/sites/2');
    expect(within(fields).getByText('已封存')).toBeInTheDocument();
  });

  it('欄位列表和「網站」列同時出現：載入完才畫，不會事後長出一列把下面推下去', async () => {
    // Arrange
    serveSites([exampleSite({ name: '範例官網', items: [LINKED], itemCount: 1 })]);

    // Act
    openItem();
    const fields = await screen.findByRole('region', { name: '欄位' });
    await within(fields).findByText('狀態');

    // Assert
    expect(within(fields).getByRole('link', { name: '範例官網' })).toBeInTheDocument();
  });

  it('訪客：不顯示', async () => {
    // Arrange
    signIn({ user: { ...exampleMember, role: 'guest' } });
    serveSites([exampleSite({ items: [LINKED], itemCount: 1 })], { asGuest: true });

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).queryByText('網站')).not.toBeInTheDocument();
  });

  it('網站讀不到：不顯示這一列，其他欄位照常', async () => {
    // Arrange
    serveSites([exampleSite()]);
    server.use(http.get('/v1/items/:itemKey/sites', () => failure(500, 'internal', '失敗。')));

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).getByText('負責人')).toBeInTheDocument();
    expect(within(fields).queryByText('網站')).not.toBeInTheDocument();
  });

  it('組織的網站清單讀不到：同樣不顯示', async () => {
    // Arrange
    serveSites([exampleSite()]);
    server.use(http.get('/v1/sites', () => failure(500, 'internal', '失敗。')));

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).queryByText('網站')).not.toBeInTheDocument();
  });
});

describe('項目的「網站」列：連結與取消連結', () => {
  it('連結網站：選單只列還沒連、沒封存的；選了就送出，標籤出現', async () => {
    // Arrange
    const backend = serveSites(
      [
        exampleSite({ number: 1, name: '已連的站', items: [LINKED], itemCount: 1 }),
        exampleSite({ number: 2, name: '可以連的站' }),
        exampleSite({ number: 3, name: '封存的站', archivedAt: '2026-12-01T00:00:00Z' }),
      ],
      { items: [LINKED] },
    );
    const { user } = openItem();
    const fields = await fieldsPanel();
    const picker = within(fields).getByRole('combobox', { name: '連結網站' });

    // Act
    const names = (await openOptions(user, picker)).map((option) => option.textContent);
    await chooseOption(user, picker, '可以連的站');

    // Assert
    expect(names).toEqual(['可以連的站']);
    expect(await within(fields).findByRole('link', { name: '可以連的站' })).toHaveAttribute('href', '/sites/2');
    expect(backend.writes[0]?.url.pathname).toBe('/v1/sites/2/items');
    expect(backend.writes[0]?.body).toEqual({ itemKey: 'SMK-7' });
  });

  it('取消連結：送出 DELETE，標籤消失', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ number: 1, name: '範例官網', items: [LINKED], itemCount: 1 })]);
    const { user } = openItem();
    const fields = await fieldsPanel();

    // Act
    await user.click(within(fields).getByRole('button', { name: '取消連結 範例官網' }));

    // Assert
    await waitFor(() => {
      expect(within(fields).queryByRole('link', { name: '範例官網' })).not.toBeInTheDocument();
    });
    expect(backend.writes.map((write) => write.url.pathname)).toEqual(['/v1/sites/1/items/SMK-7']);
  });

  it('封存的網站也能取消連結', async () => {
    // Arrange
    serveSites([exampleSite({ number: 2, name: '舊活動站', archivedAt: '2026-12-01T00:00:00Z', items: [LINKED], itemCount: 1 })]);
    const { user } = openItem();
    const fields = await fieldsPanel();

    // Act
    await user.click(within(fields).getByRole('button', { name: '取消連結 舊活動站' }));

    // Assert
    await waitFor(() => {
      expect(within(fields).queryByRole('link', { name: '舊活動站' })).not.toBeInTheDocument();
    });
  });

  it('被後端擋下（403）：說明要有編輯權限，標籤照舊', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ number: 2, name: '可以連的站' })], { items: [LINKED] });
    backend.rejectNext({ status: 403, code: 'knowledge.forbidden', message: '沒有權限。' });
    const { user } = openItem();
    const fields = await fieldsPanel();

    // Act
    await chooseOption(user, within(fields).getByRole('combobox', { name: '連結網站' }), '可以連的站');

    // Assert
    expect(await within(fields).findByRole('alert')).toHaveTextContent('編輯權限');
    expect(within(fields).queryByRole('link', { name: '可以連的站' })).not.toBeInTheDocument();
  });
});

describe('項目的「網站」列：唯讀', () => {
  it('沒有 item.update：看得到標籤，沒有取消連結與「連結網站」', async () => {
    // Arrange
    signIn({ detail: smkDetail({ myPermissions: ['item.read', 'comment.create'] }) });
    serveSites([exampleSite({ name: '範例官網', items: [LINKED], itemCount: 1 }), exampleSite({ number: 2, name: '別的站' })]);

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).getByRole('link', { name: '範例官網' })).toBeInTheDocument();
    expect(within(fields).queryByRole('button', { name: /取消連結/ })).not.toBeInTheDocument();
    expect(within(fields).queryByRole('combobox', { name: '連結網站' })).not.toBeInTheDocument();
  });

  it('專案封存了：一樣唯讀', async () => {
    // Arrange
    signIn({ detail: archivedDetail(smkDetail()) });
    serveSites([exampleSite({ name: '範例官網', items: [LINKED], itemCount: 1 })]);

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).getByRole('link', { name: '範例官網' })).toBeInTheDocument();
    expect(within(fields).queryByRole('button', { name: /取消連結/ })).not.toBeInTheDocument();
    expect(within(fields).queryByRole('combobox', { name: '連結網站' })).not.toBeInTheDocument();
  });

  it('唯讀、沒連任何網站：不顯示這一列（沒有東西可看）', async () => {
    // Arrange
    signIn({ detail: smkDetail({ myPermissions: ['item.read', 'comment.create'] }) });
    serveSites([exampleSite({ name: '別的站' })]);

    // Act
    openItem();

    // Assert
    const fields = await fieldsPanel();
    expect(within(fields).queryByText('網站')).not.toBeInTheDocument();
  });
});

describe('項目的「網站」列：焦點與不消失', () => {
  it('取消連結之後焦點不掉到頁面本體：移到前一個標籤的取消連結，最後一個移到「連結網站」', async () => {
    // Arrange
    serveSites([
      exampleSite({ number: 1, name: 'A 站', items: [LINKED], itemCount: 1 }),
      exampleSite({ number: 2, name: 'B 站', items: [LINKED], itemCount: 1 }),
    ]);
    const { user } = openItem();
    const fields = await fieldsPanel();

    // Act / Assert
    await user.click(within(fields).getByRole('button', { name: '取消連結 B 站' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(within(fields).getByRole('button', { name: '取消連結 A 站' }));
    });
    await user.click(within(fields).getByRole('button', { name: '取消連結 A 站' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(within(fields).getByRole('combobox', { name: '連結網站' }));
    });
  });

  it('取消連結最後一個、條件變成不顯示（只連了封存的網站）：列不當場消失，焦點留在列裡', async () => {
    // Arrange
    serveSites([exampleSite({ number: 2, name: '舊活動站', archivedAt: '2026-12-01T00:00:00Z', items: [LINKED], itemCount: 1 })]);
    const { user } = openItem();
    const fields = await fieldsPanel();

    // Act
    await user.click(within(fields).getByRole('button', { name: '取消連結 舊活動站' }));

    // Assert
    await waitFor(() => {
      expect(within(fields).queryByRole('link', { name: '舊活動站' })).not.toBeInTheDocument();
    });
    expect(within(fields).getByText('網站')).toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(fields.contains(document.activeElement)).toBe(true);
  });

  it('網站封存了（409 site.archived）：連結與取消連結都顯示伺服器說的原因', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ number: 1, name: '已連的站', items: [LINKED], itemCount: 1 }), exampleSite({ number: 2, name: '可以連的站' })], {
      items: [LINKED],
    });
    const { user } = openItem();
    const fields = await fieldsPanel();
    const archived = { status: 409, code: 'site.archived', message: '這個網站已經封存，只能看。' } as const;

    // Act
    backend.rejectNext(archived);
    await chooseOption(user, within(fields).getByRole('combobox', { name: '連結網站' }), '可以連的站');
    expect(await within(fields).findByRole('alert')).toHaveTextContent('這個網站已經封存，只能看。');
    backend.rejectNext(archived);
    await user.click(within(fields).getByRole('button', { name: '取消連結 已連的站' }));

    // Assert
    await waitFor(() => {
      expect(within(fields).getByRole('alert')).toHaveTextContent('這個網站已經封存，只能看。');
    });
    expect(within(fields).getByRole('link', { name: '已連的站' })).toBeInTheDocument();
  });

  it('換項目：欄位區不留著上一個項目的網站標籤', async () => {
    // Arrange
    serveSites([exampleSite({ number: 1, name: '範例官網', items: [LINKED], itemCount: 1 })]);
    const other = detailOf(smkItem({ number: 8, title: '另一個項目' }), '說明');
    serveItem(other);
    serveActivity(other.key, [created()]);
    const { router } = openItem();
    expect(await within(await fieldsPanel()).findByRole('link', { name: '範例官網' })).toBeInTheDocument();

    // Act
    await act(() => router.navigate('/projects/SMK/items/SMK-8'));

    // Assert
    await screen.findByRole('heading', { name: '另一個項目' });
    const fields = await fieldsPanel();
    expect(within(fields).queryByRole('link', { name: '範例官網' })).not.toBeInTheDocument();
  });
});
