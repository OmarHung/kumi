import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SessionUser } from '../../api/types';
import { signedInAs } from '../../test/api';
import { exampleMember, exampleOwner } from '../../test/fixtures';
import { serveLocale } from '../../test/locale';
import { renderApp } from '../../test/renderApp';
import { chooseOption, openOptions } from '../../test/select';

const exampleAdmin: SessionUser = { ...exampleOwner, role: 'admin' };


function openOrganization(user: SessionUser = exampleAdmin) {
  signedInAs(user);
  const backend = serveLocale();
  const view = renderApp('/organization');
  return { ...view, backend };
}

describe('設定中心：組織', () => {
  it('管理員看到唯讀的組織名稱與時區，預設語言是目前的值', async () => {
    // Arrange & Act
    openOrganization();

    // Assert
    const profile = await screen.findByRole('region', { name: '基本資料' });
    const facts = within(profile).getAllByRole('term').map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(facts).toEqual([['名稱', '範例組織'], ['時區', 'Asia/Taipei']]);
    const language = screen.getByRole('region', { name: '預設語言' });
    expect(within(language).getByRole('combobox', { name: '預設語言' })).toHaveTextContent('繁體中文');
    expect(within(language).getByText('沒有自己選語言、瀏覽器的語言也不在清單裡的成員，看到的是這個語言。')).toBeInTheDocument();
  });

  it('下面的說明接在選單上（aria-describedby），寫實際的生效時機', async () => {
    // Arrange
    openOrganization();

    // Act
    const select = await screen.findByRole('combobox', { name: '預設語言' });

    // Assert
    expect(select).toHaveAccessibleDescription('成員自己選的語言不受影響；其他成員下次載入頁面時套用。');
  });

  it('預設語言有八種，沒有「跟著瀏覽器」', async () => {
    // Arrange
    const { user } = openOrganization();
    const select = await screen.findByRole('combobox', { name: '預設語言' });

    // Act
    const options = await openOptions(user, select);

    // Assert
    expect(options.map((option) => option.textContent)).toEqual(['繁體中文', '简体中文', 'English', '日本語', '한국어', 'Français', 'Deutsch', 'Español']);
  });

  it('選了就存，送出 defaultLocale；登入狀態的組織預設跟著換', async () => {
    // Arrange
    const { user, backend, queryClient } = openOrganization();
    const select = await screen.findByRole('combobox', { name: '預設語言' });

    // Act
    await chooseOption(user, select, 'Deutsch');

    // Assert
    expect(backend.organizationPuts).toEqual([{ defaultLocale: 'de' }]);
    expect(await screen.findByRole('combobox', { name: '預設語言' })).toHaveTextContent('Deutsch');
    expect(queryClient.getQueryData<SessionUser>(['session'])?.organizationLocale).toBe('de');
  });

  it('伺服器拒絕時說明原因，選單回到原本的值', async () => {
    // Arrange
    const { user, backend } = openOrganization();
    const select = await screen.findByRole('combobox', { name: '預設語言' });
    backend.rejectNext();

    // Act
    await chooseOption(user, select, 'English');

    // Assert
    expect(await screen.findByRole('alert')).toHaveTextContent('不支援這個語言。');
    expect(screen.getByRole('combobox', { name: '預設語言' })).toHaveTextContent('繁體中文');
  });

  it('成員在次導覽看不到，打了網址說沒有權限', async () => {
    // Arrange
    signedInAs(exampleMember);
    renderApp('/organization');

    // Act
    const nav = await screen.findByRole('navigation', { name: '設定' });

    // Assert
    expect(within(nav).queryByRole('link', { name: '組織' })).not.toBeInTheDocument();
    expect(await screen.findByText('只有組織的擁有者與管理員可以看組織的設定。')).toBeInTheDocument();
  });

  it('管理員在次導覽看得到「組織」、目前所在標 aria-current', async () => {
    // Arrange
    openOrganization();

    // Act
    const nav = await screen.findByRole('navigation', { name: '設定' });

    // Assert
    expect(within(nav).getByRole('link', { name: '組織' })).toHaveAttribute('aria-current', 'page');
  });
});
