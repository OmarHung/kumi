import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedInAs } from '../../test/api';
import { exampleMember } from '../../test/fixtures';
import { renderApp } from '../../test/renderApp';

describe('側欄：網站', () => {
  it('成員看得到「網站」，連到 /sites，排在「知識庫」後面', async () => {
    // Arrange
    signedInAs(exampleMember);

    // Act
    renderApp('/my-work');

    // Assert
    const nav = await screen.findByRole('navigation', { name: '主要導覽' });
    const link = within(nav).getByRole('link', { name: '網站' });
    expect(link).toHaveAttribute('href', '/sites');
    const names = within(nav)
      .getAllByRole('link')
      .map((entry) => entry.textContent);
    expect(names.indexOf('網站')).toBe(names.indexOf('知識庫') + 1);
  });

  it('訪客不顯示「網站」', async () => {
    // Arrange
    signedInAs({ ...exampleMember, role: 'guest' });

    // Act
    renderApp('/my-work');

    // Assert
    const nav = await screen.findByRole('navigation', { name: '主要導覽' });
    expect(within(nav).getByRole('link', { name: '知識庫' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: '網站' })).not.toBeInTheDocument();
  });
});
