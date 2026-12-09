import { screen, waitFor, within } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';
import { queryKeys } from '../../api/queryKeys';
import type { SessionUser } from '../../api/types';
import { ok, signedInAs } from '../../test/api';
import { server } from '../../test/server';
import { exampleOwner } from '../../test/fixtures';
import { serveLocale } from '../../test/locale';
import { serveAccount } from '../../test/account';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';


async function openLanguage(user: SessionUser = exampleOwner, title = '語言') {
  signedInAs(user);
  serveAccount({ currentPassword: 'example-pass-1' });
  const backend = serveLocale();
  const view = renderApp('/account');
  const region = await screen.findByRole('region', { name: title });
  return { ...view, backend, region, select: await within(region).findByRole('combobox', { name: title }) };
}

describe('我的帳號：語言', () => {
  it('在基本資料後面、密碼前面；選項第一個是跟著瀏覽器，其餘八種用那個語言自己的寫法', async () => {
    // Arrange
    const { user, select } = await openLanguage();

    // Act
    const options = await openOptions(user, select);

    // Assert
    expect(options.map((option) => option.textContent)).toEqual([
      '跟著瀏覽器', '繁體中文', '简体中文', 'English', '日本語', '한국어', 'Français', 'Deutsch', 'Español',
    ]);
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings.slice(0, 3)).toEqual(['基本資料', '語言', '密碼']);
  });

  it('沒選語言時註明現在依瀏覽器的哪一種；瀏覽器的語言不在清單裡時說用組織的預設', async () => {
    // Arrange
    Object.defineProperty(window.navigator, 'languages', { value: ['pt-BR'], configurable: true });
    const { region } = await openLanguage(exampleOwner);

    // Act & Assert
    expect(within(region).getByText('瀏覽器的語言不在清單裡，目前使用組織的預設語言：繁體中文。')).toBeInTheDocument();
  });

  it('選了語言就送出、立刻換：<html lang> 變了、區塊的字換成那個語言、登入狀態記下偏好', async () => {
    // Arrange
    const { user, backend, select, queryClient } = await openLanguage();

    // Act
    await chooseOption(user, select, '日本語');

    // Assert
    expect(await screen.findByRole('region', { name: '言語' })).toBeInTheDocument();
    expect(backend.accountPuts).toEqual([{ locale: 'ja' }]);
    expect(document.documentElement.lang).toBe('ja');
    const session = queryClient.getQueryData<SessionUser>(queryKeys.session);
    expect(session?.localePreference).toBe('ja');
  });

  it.each([
    ['English', 'en', 'Language'],
    ['简体中文', 'zh-Hans', '语言'],
    ['한국어', 'ko', '언어'],
    ['Français', 'fr', 'Langue'],
    ['Deutsch', 'de', 'Sprache'],
    ['Español', 'es', 'Idioma'],
  ] as const)('選 %s：送出 %s，區塊的標題變成「%s」', async (name, code, title) => {
    // Arrange
    const { user, backend, select } = await openLanguage();

    // Act
    await chooseOption(user, select, name);

    // Assert
    expect(await screen.findByRole('region', { name: title })).toBeInTheDocument();
    expect(backend.accountPuts).toEqual([{ locale: code }]);
    expect(document.documentElement.lang).toBe(code);
  });

  it('改回跟著瀏覽器：送 null，語言依瀏覽器（這裡是台灣的繁中）', async () => {
    // Arrange
    // 登入狀態的偏好是 en：載入之後依它換成英文，所以一開始就等英文的標題。
    const { user, backend, select: englishSelect } = await openLanguage({ ...exampleOwner, localePreference: 'en' }, 'Language');
    await waitFor(() => { expect(document.documentElement.lang).toBe('en'); });

    // Act
    await chooseOption(user, englishSelect, 'Use browser language');

    // Assert
    expect(await screen.findByRole('region', { name: '語言' })).toBeInTheDocument();
    expect(backend.accountPuts).toEqual([{ locale: null }]);
    expect(document.documentElement.lang).toBe('zh-Hant');
  });

  it('伺服器拒絕時說明原因、語言不變、選單回到原本的值', async () => {
    // Arrange
    const { user, backend, select, region } = await openLanguage();
    backend.rejectNext();

    // Act
    await chooseOption(user, select, 'English');

    // Assert
    expect(await within(region).findByRole('alert')).toHaveTextContent('不支援這個語言。');
    expect(document.documentElement.lang).not.toBe('en');
    expect(within(region).getByRole('combobox', { name: '語言' })).toHaveTextContent('跟著瀏覽器');
  });

  it('送出期間有一個帶舊偏好的登入狀態回應晚到，剛選的語言不會被換回去', async () => {
    // Arrange
    const { user, select, queryClient } = await openLanguage();
    let releaseStale: () => void = () => undefined;
    const stale = new Promise<void>((resolve) => {
      releaseStale = resolve;
    });
    server.use(
      http.get('/v1/session', async () => {
        await stale;
        return ok({ user: exampleOwner, scopes: null });
      }),
    );
    void queryClient.refetchQueries({ queryKey: queryKeys.session });

    // Act
    await chooseOption(user, select, 'English');
    expect(await screen.findByRole('region', { name: 'Language' })).toBeInTheDocument();
    releaseStale();
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Assert
    expect(queryClient.getQueryData<SessionUser>(queryKeys.session)?.localePreference).toBe('en');
    expect(screen.getByRole('region', { name: 'Language' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
  });

  it('選跟著瀏覽器而算出來的語言和目前相同時，不讓查詢快取失效', async () => {
    // Arrange
    // 偏好是繁中、瀏覽器也是繁中：改成跟著瀏覽器，語言不變，不需要重抓伺服器的文字。
    const { user, select, queryClient } = await openLanguage({ ...exampleOwner, localePreference: 'zh-Hant' });
    await waitFor(() => { expect(select).toHaveTextContent('繁體中文'); });
    let invalidations = 0;
    const original = queryClient.invalidateQueries.bind(queryClient);
    queryClient.invalidateQueries = (...args: Parameters<typeof original>) => {
      invalidations += 1;
      return original(...args);
    };

    // Act
    await chooseOption(user, select, '跟著瀏覽器');
    await waitFor(() => {
      expect(queryClient.getQueryData<SessionUser>(queryKeys.session)?.localePreference).toBeNull();
    });

    // Assert
    expect(invalidations).toBe(0);
  });
});
