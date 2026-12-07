import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { delay, http } from 'msw';
import { failure, ok, signedInAs } from '../../test/api';
import { server } from '../../test/server';
import { agyDetail, exampleMember, exampleOwner, smkDetail } from '../../test/fixtures';
import { describedBy, EMPTY_DESCRIPTION, serveDescriptionTemplates, serveProjectDescription } from '../../test/projectDescription';
import { archivedDetail } from '../../test/projects';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';
import { exampleSite, exampleSiteProject, serveSites, toSiteRef } from '../../test/sites';

const SMK_LINK = exampleSiteProject({ key: 'SMK', name: '冒煙測試' });
const readerDetail = () => smkDetail({ myPermissions: ['item.read_own', 'comment.create'] });

// signedInAs 會把網站的讀取端點設成空的：它要在 serveSites 之前呼叫，後蓋的才算。所以預設的登入放在 beforeEach，要換人或專案的測試自己先 signIn。
beforeEach(() => {
  signIn();
});

function signIn(options: { readonly detail?: ReturnType<typeof smkDetail>; readonly user?: typeof exampleOwner } = {}) {
  signedInAs(options.user ?? exampleOwner, { details: [options.detail ?? smkDetail()] });
}

function openInfo(options: { readonly text?: string | null } = {}) {
  serveDescriptionTemplates();
  serveProjectDescription('SMK', options.text === undefined || options.text === null ? EMPTY_DESCRIPTION : describedBy(options.text));
  return renderApp('/projects/SMK/info');
}

async function sitesSection() {
  return screen.findByRole('region', { name: '網站' });
}

describe('資訊頁的「網站」區：看', () => {
  it('列出連結的網站：名稱連到網站頁、網址是新分頁的外部連結，封存的標「已封存」', async () => {
    // Arrange
    serveSites([
      exampleSite({ number: 1, name: '範例官網', url: 'https://www.example.com', projects: [SMK_LINK] }),
      exampleSite({ number: 2, name: '舊活動站', url: null, archivedAt: '2026-12-01T00:00:00Z', projects: [SMK_LINK] }),
    ]);

    // Act
    openInfo();

    // Assert
    const section = await sitesSection();
    expect(await within(section).findByRole('link', { name: '範例官網' })).toHaveAttribute('href', '/sites/1');
    const external = within(section).getByRole('link', { name: /https:\/\/www\.example\.com/ });
    expect(external).toHaveAttribute('href', 'https://www.example.com');
    expect(external).toHaveAttribute('target', '_blank');
    expect(within(section).getByRole('link', { name: '舊活動站' })).toHaveAttribute('href', '/sites/2');
    expect(within(section).getByText('已封存')).toBeInTheDocument();
  });

  it('沒有 project.manage 又沒有連結任何網站：整區不顯示', async () => {
    // Arrange
    signIn({ detail: readerDetail() });
    serveSites([exampleSite({ name: '別的站' })]);

    // Act
    openInfo({ text: '主機：example-host' });

    // Assert
    expect(await screen.findByText(/example-host/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '網站' })).not.toBeInTheDocument();
  });

  it('沒有 project.manage 但有連結：看得到，沒有任何操作', async () => {
    // Arrange
    signIn({ detail: readerDetail() });
    serveSites([exampleSite({ name: '範例官網', projects: [SMK_LINK] })]);

    // Act
    openInfo();

    // Assert
    const section = await sitesSection();
    expect(await within(section).findByRole('link', { name: '範例官網' })).toBeInTheDocument();
    expect(within(section).queryByRole('button')).not.toBeInTheDocument();
    expect(within(section).queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('訪客：整區不顯示', async () => {
    // Arrange
    signIn({ user: { ...exampleMember, role: 'guest' } });
    serveSites([exampleSite({ projects: [SMK_LINK] })], { asGuest: true });

    // Act
    openInfo({ text: '主機：example-host' });

    // Assert
    expect(await screen.findByText(/example-host/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '網站' })).not.toBeInTheDocument();
  });

  it('有 project.manage、還沒連任何網站：區塊在，說明這是做什麼的，有「連結網站」與「建立網站」', async () => {
    // Arrange
    serveSites([exampleSite({ name: '範例官網' })]);

    // Act
    openInfo();

    // Assert
    const section = await sitesSection();
    expect(await within(section).findByText('還沒有連結的網站。')).toBeInTheDocument();
    expect(await within(section).findByRole('combobox', { name: '連結網站' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: '建立網站' })).toBeInTheDocument();
  });
});

describe('資訊頁的「網站」區：連結與取消連結', () => {
  it('取消連結：送出 DELETE，那一列消失', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ number: 1, name: '範例官網', projects: [SMK_LINK] })]);
    const { user } = openInfo();
    const section = await sitesSection();

    // Act
    await user.click(await within(section).findByRole('button', { name: '取消連結 範例官網' }));

    // Assert
    await waitFor(() => {
      expect(within(section).queryByRole('link', { name: '範例官網' })).not.toBeInTheDocument();
    });
    expect(backend.writes.map((write) => write.url.pathname)).toEqual(['/v1/sites/1/projects/SMK']);
  });

  it('連結網站：選單只列還沒連、沒封存的網站；選了就連上', async () => {
    // Arrange
    const backend = serveSites(
      [
        exampleSite({ number: 1, name: '已連的站', projects: [SMK_LINK] }),
        exampleSite({ number: 2, name: '可以連的站' }),
        exampleSite({ number: 3, name: '封存的站', archivedAt: '2026-12-01T00:00:00Z' }),
      ],
      { projects: [SMK_LINK] },
    );
    const { user } = openInfo();
    const section = await sitesSection();
    const picker = await within(section).findByRole('combobox', { name: '連結網站' });

    // Act
    const options = await openOptions(user, picker);
    const names = options.map((option) => option.textContent);
    await chooseOption(user, picker, '可以連的站');

    // Assert
    expect(names).toEqual(['可以連的站']);
    expect(await within(section).findByRole('link', { name: '可以連的站' })).toHaveAttribute('href', '/sites/2');
    expect(backend.writes[0]?.body).toEqual({ projectKey: 'SMK' });
  });

  it('沒有 project.manage 被後端擋下（403）：說明要找專案管理者', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ number: 2, name: '可以連的站' })], { projects: [SMK_LINK] });
    backend.rejectNext({ status: 403, code: 'knowledge.forbidden', message: '沒有權限。' });
    const { user } = openInfo();
    const section = await sitesSection();
    const picker = await within(section).findByRole('combobox', { name: '連結網站' });

    // Act
    await chooseOption(user, picker, '可以連的站');

    // Assert
    expect(await within(section).findByRole('alert')).toHaveTextContent('要有這個專案的管理權限才能連結');
  });

  it('封存的專案照樣能連結與建立', async () => {
    // Arrange
    signIn({ detail: archivedDetail(smkDetail()) });
    serveSites([exampleSite({ name: '範例官網' })]);

    // Act
    openInfo();

    // Assert
    const section = await sitesSection();
    expect(await within(section).findByRole('combobox', { name: '連結網站' })).toBeInTheDocument();
    expect(within(section).getByRole('button', { name: '建立網站' })).toBeInTheDocument();
  });
});

describe('資訊頁的「網站」區：建立網站', () => {
  it('名稱預先填專案名稱；專案有說明時預設勾選複製：先建立再連結，留在資訊頁', async () => {
    // Arrange
    const backend = serveSites([], { projects: [SMK_LINK] });
    const { user, router } = openInfo({ text: '## 主機\n- example-host' });
    const section = await sitesSection();

    // Act
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    const dialog = await screen.findByRole('dialog', { name: '建立網站' });
    const name = within(dialog).getByRole('textbox', { name: '名稱' });
    const copy = await within(dialog).findByRole('checkbox', { name: '把專案說明複製過去' });
    expect(name).toHaveValue('冒煙測試');
    expect(copy).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: '建立並連結' }));

    // Assert
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '建立網站' })).not.toBeInTheDocument();
    });
    expect(await within(section).findByRole('link', { name: '冒煙測試' })).toHaveAttribute('href', '/sites/1');
    expect(backend.writes.map((write) => write.url.pathname)).toEqual(['/v1/sites', '/v1/sites/1/projects']);
    expect(backend.writes[0]?.body).toEqual({ name: '冒煙測試', description: '## 主機\n- example-host' });
    expect(backend.writes[1]?.body).toEqual({ projectKey: 'SMK' });
    expect(router.state.location.pathname).toBe('/projects/SMK/info');
  });

  it('取消勾選就不複製說明；專案沒有說明時沒有這個勾選', async () => {
    // Arrange
    const backend = serveSites([], { projects: [SMK_LINK] });
    const { user } = openInfo({ text: '內容' });
    const section = await sitesSection();
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    const dialog = await screen.findByRole('dialog', { name: '建立網站' });

    // Act
    await user.click(await within(dialog).findByRole('checkbox', { name: '把專案說明複製過去' }));
    await user.click(within(dialog).getByRole('button', { name: '建立並連結' }));

    // Assert
    await waitFor(() => {
      expect(backend.writes).toHaveLength(2);
    });
    expect(backend.writes[0]?.body).toEqual({ name: '冒煙測試' });
  });

  it('專案還沒有說明：沒有複製的勾選', async () => {
    // Arrange
    serveSites([], { projects: [SMK_LINK] });
    const { user } = openInfo();
    const section = await sitesSection();

    // Act
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    const dialog = await screen.findByRole('dialog', { name: '建立網站' });

    // Assert
    await waitFor(() => {
      expect(within(dialog).getByRole('textbox', { name: '名稱' })).toHaveValue('冒煙測試');
    });
    expect(within(dialog).queryByRole('checkbox', { name: '把專案說明複製過去' })).not.toBeInTheDocument();
  });

  it('名稱和別的網站重複（409）：錯誤掛在名稱欄，對話框不關，也沒有送出連結', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ name: '冒煙測試' })], { projects: [SMK_LINK] });
    const { user } = openInfo();
    const section = await sitesSection();
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    const dialog = await screen.findByRole('dialog', { name: '建立網站' });

    // Act
    await user.click(within(dialog).getByRole('button', { name: '建立並連結' }));

    // Assert
    expect(await within(dialog).findByText('同名的網站已經在了，可以從「連結網站」選它。')).toBeInTheDocument();
    expect(backend.writes).toHaveLength(1);
  });

  it('名稱清空：不送出，說要填名稱', async () => {
    // Arrange
    const backend = serveSites([], { projects: [SMK_LINK] });
    const { user } = openInfo();
    const section = await sitesSection();
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    const dialog = await screen.findByRole('dialog', { name: '建立網站' });

    // Act
    await user.clear(within(dialog).getByRole('textbox', { name: '名稱' }));
    await user.click(within(dialog).getByRole('button', { name: '建立並連結' }));

    // Assert
    expect(await within(dialog).findByText('請填網站名稱。')).toBeInTheDocument();
    expect(backend.writes).toHaveLength(0);
  });

  it('建立成功但連結失敗：說明網站已建立，再按一次只補連結、不重複建立', async () => {
    // Arrange
    const backend = serveSites([], { projects: [SMK_LINK] });
    const { user } = openInfo();
    const section = await sitesSection();
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    const dialog = await screen.findByRole('dialog', { name: '建立網站' });
    await within(dialog).findByRole('textbox', { name: '名稱' });
    // 連結專案的請求只失敗一次（msw 的 once）：建立已經成功，再按一次要走真的假後端。
    server.use(http.post('/v1/sites/:number/projects', () => failure(500, 'internal', '連結失敗。'), { once: true }));
    const submit = within(dialog).getByRole('button', { name: '建立並連結' });

    // Act
    await user.click(submit);
    expect(await within(dialog).findByText(/網站已經建立/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '連結專案' }));

    // Assert
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '建立網站' })).not.toBeInTheDocument();
    });
    expect(backend.writes.map((write) => write.url.pathname)).toEqual(['/v1/sites', '/v1/sites/1/projects']);
  });
});

describe('資訊頁的「網站」區：不事後長出來', () => {
  it('沒有 project.manage、有連結的網站：專案說明出現時網站區已經在（網站查詢慢也一樣）', async () => {
    // Arrange
    signIn({ detail: readerDetail() });
    const linked = exampleSite({ name: '範例官網', projects: [SMK_LINK] });
    serveSites([linked]);
    server.use(
      http.get('/v1/projects/SMK/sites', async () => {
        await delay(80);
        return ok([toSiteRef(linked)]);
      }),
    );

    // Act
    openInfo({ text: '主機：example-host' });
    await screen.findByText(/example-host/);

    // Assert
    expect(screen.getByRole('region', { name: '網站' })).toBeInTheDocument();
  });

  it('網站讀不到、不能管理：那一區不顯示，也不擋專案說明', async () => {
    // Arrange
    signIn({ detail: readerDetail() });
    serveSites([]);
    server.use(http.get('/v1/projects/SMK/sites', () => failure(500, 'internal', '讀不到。')));

    // Act
    openInfo({ text: '主機：example-host' });

    // Assert
    expect(await screen.findByText(/example-host/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '網站' })).not.toBeInTheDocument();
  });

  it('組織的網站清單（能管理時）也等載入完：「連結網站」一開始就在，「建立網站」不會被擠', async () => {
    // Arrange
    serveSites([exampleSite({ name: '可以連的站' })]);

    // Act
    openInfo({ text: '主機：example-host' });
    await screen.findByText(/example-host/);

    // Assert
    const section = screen.getByRole('region', { name: '網站' });
    expect(within(section).getByRole('combobox', { name: '連結網站' })).toBeInTheDocument();
  });

  it('換專案：網站區不留著上一個專案的網站', async () => {
    // Arrange
    signedInAs(exampleOwner, { details: [smkDetail(), agyDetail()] });
    serveSites([exampleSite({ name: '範例官網', projects: [SMK_LINK] })]);
    serveDescriptionTemplates();
    serveProjectDescription('SMK', describedBy('冒煙的說明'));
    serveProjectDescription('AGY', describedBy('接案的說明'));
    const { router } = renderApp('/projects/SMK/info');
    expect(await within(await sitesSection()).findByRole('link', { name: '範例官網' })).toBeInTheDocument();

    // Act
    await act(() => router.navigate('/projects/AGY/info'));

    // Assert
    expect(await screen.findByText('接案的說明')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '範例官網' })).not.toBeInTheDocument();
  });
});

describe('資訊頁的「網站」區：網址與封存的網站', () => {
  it('網址不是 http 或 https（舊資料）：只當文字，不做成連結', async () => {
    // Arrange
    serveSites([exampleSite({ name: '怪站', url: 'javascript:alert(1)', projects: [SMK_LINK] })]);

    // Act
    openInfo();

    // Assert
    const section = await sitesSection();
    expect(await within(section).findByText('javascript:alert(1)')).toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: /javascript/ })).not.toBeInTheDocument();
  });

  it('網站封存了（409 site.archived）：連結與取消連結都顯示伺服器說的原因', async () => {
    // Arrange
    const backend = serveSites([exampleSite({ number: 1, name: '已連的站', projects: [SMK_LINK] }), exampleSite({ number: 2, name: '可以連的站' })], {
      projects: [SMK_LINK],
    });
    const { user } = openInfo();
    const section = await sitesSection();
    const archived = { status: 409, code: 'site.archived', message: '這個網站已經封存，只能看。' } as const;

    // Act
    backend.rejectNext(archived);
    await chooseOption(user, await within(section).findByRole('combobox', { name: '連結網站' }), '可以連的站');
    expect(await within(section).findByRole('alert')).toHaveTextContent('這個網站已經封存，只能看。');
    backend.rejectNext(archived);
    await user.click(within(section).getByRole('button', { name: '取消連結 已連的站' }));

    // Assert
    await waitFor(() => {
      expect(within(section).getByRole('alert')).toHaveTextContent('這個網站已經封存，只能看。');
    });
    expect(within(section).getByRole('link', { name: '已連的站' })).toBeInTheDocument();
  });
});

describe('資訊頁的「網站」區：焦點', () => {
  const three = () => [
    exampleSite({ number: 1, name: 'A 站', projects: [SMK_LINK] }),
    exampleSite({ number: 2, name: 'B 站', projects: [SMK_LINK] }),
    exampleSite({ number: 3, name: 'C 站', projects: [SMK_LINK] }),
  ];

  it('取消連結之後焦點移到前一列的取消連結；第一列就移到下一列的；最後一個移到「連結網站」', async () => {
    // Arrange
    serveSites(three());
    const { user } = openInfo();
    const section = await sitesSection();

    // Act / Assert：中間那一列
    await user.click(await within(section).findByRole('button', { name: '取消連結 B 站' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(within(section).getByRole('button', { name: '取消連結 A 站' }));
    });
    // 第一列：移到下一列
    await user.click(within(section).getByRole('button', { name: '取消連結 A 站' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(within(section).getByRole('button', { name: '取消連結 C 站' }));
    });
    // 最後一個：沒有鄰居，移到「連結網站」
    await user.click(within(section).getByRole('button', { name: '取消連結 C 站' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(within(section).getByRole('combobox', { name: '連結網站' }));
    });
  });

  it('取消連結最後一個、又沒有可連的網站（封存的）：焦點移到區塊標題', async () => {
    // Arrange
    serveSites([exampleSite({ number: 1, name: '舊站', archivedAt: '2026-12-01T00:00:00Z', projects: [SMK_LINK] })]);
    const { user } = openInfo();
    const section = await sitesSection();

    // Act
    await user.click(await within(section).findByRole('button', { name: '取消連結 舊站' }));

    // Assert
    await waitFor(() => {
      expect(document.activeElement).toBe(within(section).getByRole('heading', { name: '網站' }));
    });
  });

  it('連結中「連結網站」用 aria-disabled、不是 disabled（焦點才留得住）；選了最後一個候選，焦點先移到標題', async () => {
    // Arrange
    serveSites([exampleSite({ number: 2, name: '可以連的站' })], { projects: [SMK_LINK] });
    server.use(http.post('/v1/sites/:number/projects', async () => {
      await delay(80);
      return failure(500, 'internal', '連結失敗。');
    }));
    const { user } = openInfo();
    const section = await sitesSection();
    const picker = await within(section).findByRole('combobox', { name: '連結網站' });

    // Act
    await chooseOption(user, picker, '可以連的站');

    // Assert
    expect(document.activeElement).not.toBe(document.body);
    expect(within(section).queryByRole('combobox', { name: '連結網站' })).toBeInTheDocument();
    await waitFor(() => {
      expect(within(section).getByRole('alert')).toBeInTheDocument();
    });
  });
});

describe('資訊頁的「建立網站」：網址欄', () => {
  async function openCreateDialog(user: ReturnType<typeof renderApp>['user']) {
    const section = await sitesSection();
    await user.click(await within(section).findByRole('button', { name: '建立網站' }));
    return screen.findByRole('dialog', { name: '建立網站' });
  }

  it('有選填的網址欄（預設空的）；填了就連同名稱送出', async () => {
    // Arrange
    const backend = serveSites([], { projects: [SMK_LINK] });
    const { user } = openInfo();
    const dialog = await openCreateDialog(user);
    const url = within(dialog).getByRole('textbox', { name: '網址' });
    expect(url).toHaveValue('');

    // Act
    await user.type(url, 'https://new.example.com');
    await user.click(within(dialog).getByRole('button', { name: '建立並連結' }));

    // Assert
    await waitFor(() => {
      expect(backend.writes).toHaveLength(2);
    });
    expect(backend.writes[0]?.body).toEqual({ name: '冒煙測試', url: 'https://new.example.com' });
  });

  it('網址不合格（422 site.url_invalid）：錯誤掛在網址欄，對話框留著', async () => {
    // Arrange
    const backend = serveSites([], { projects: [SMK_LINK] });
    backend.rejectNext({ status: 422, code: 'site.url_invalid', message: '網址要是 http 或 https 開頭。', path: 'url' });
    const { user } = openInfo();
    const dialog = await openCreateDialog(user);

    // Act
    await user.type(within(dialog).getByRole('textbox', { name: '網址' }), 'ftp://x');
    await user.click(within(dialog).getByRole('button', { name: '建立並連結' }));

    // Assert
    expect(await within(dialog).findByText('網址要是 http 或 https 開頭。')).toBeInTheDocument();
    expect(backend.writes).toHaveLength(1);
  });
});
