import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { exampleMember } from '../../test/fixtures';
import { currentPath, renderApp } from '../../test/renderApp';
import { exampleSite, serveSites } from '../../test/sites';

const OPEN = '{Control>}k{/Control}';

async function openJump(user: ReturnType<typeof renderApp>['user']) {
  await user.keyboard(OPEN);
  const dialog = await screen.findByRole('dialog', { name: '搜尋或跳到' });
  return { dialog, input: within(dialog).getByRole('combobox', { name: '搜尋或跳到' }) };
}

describe('快速跳轉：網站', () => {
  it('打字後多一組「網站」，選了到網站頁', async () => {
    // Arrange
    signedInAs(exampleMember);
    serveSites([exampleSite({ number: 3, name: '範例電商', url: 'https://shop.example.com' }), exampleSite({ number: 4, name: '別的站' })]);
    const { user, router } = renderApp('/my-work');
    const { dialog, input } = await openJump(user);

    // Act
    await user.type(input, '電商');

    // Assert
    const group = await within(dialog).findByRole('group', { name: '網站' });
    const option = within(group).getByRole('option', { name: /範例電商/ });
    expect(within(group).queryByRole('option', { name: /別的站/ })).not.toBeInTheDocument();
    await user.click(option);
    expect(currentPath(router)).toBe('/sites/3');
  });

  it('沒有輸入時沒有「網站」的結果組，只有頁面組的「網站」（前往清單頁）', async () => {
    // Arrange
    signedInAs(exampleMember);
    serveSites([exampleSite()]);
    const { user } = renderApp('/my-work');

    // Act
    const { dialog } = await openJump(user);

    // Assert
    expect(within(dialog).queryByRole('group', { name: '網站' })).not.toBeInTheDocument();
    const pages = within(dialog).getByRole('group', { name: '頁面' });
    expect(within(pages).getByRole('option', { name: '網站' })).toBeInTheDocument();
  });

  it('訪客：頁面組沒有「網站」，打字也不查', async () => {
    // Arrange
    signedInAs({ ...exampleMember, role: 'guest' });
    serveSites([exampleSite({ name: '範例電商' })]);
    const { user } = renderApp('/my-work');
    const { dialog, input } = await openJump(user);

    // Act
    await user.type(input, '電商');

    // Assert
    expect(await within(dialog).findByText('沒有符合的結果。')).toBeInTheDocument();
    expect(within(dialog).queryByRole('group', { name: '網站' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('option', { name: '網站' })).not.toBeInTheDocument();
  });
});
