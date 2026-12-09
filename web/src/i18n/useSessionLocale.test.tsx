import { i18n } from '@lingui/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionUser } from '../api/types';
import { exampleOwner } from '../test/fixtures';
import { applyLocale } from './applyLocale';
import { useSessionLocale } from './useSessionLocale';

function setup(initial: SessionUser | null) {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  const view = renderHook(({ user }) => { useSessionLocale(user); }, { wrapper, initialProps: { user: initial } });
  return { ...view, invalidate };
}

function browserSpeaks(...languages: string[]) {
  Object.defineProperty(window.navigator, 'languages', { value: languages, configurable: true });
}

afterEach(async () => {
  browserSpeaks('zh-TW');
  await applyLocale('zh-Hant');
});

describe('useSessionLocale', () => {
  it('個人設定的語言和目前不同就換，並讓快取失效', async () => {
    // Arrange & Act
    const { invalidate } = setup({ ...exampleOwner, localePreference: 'ja' });

    // Assert
    await waitFor(() => { expect(i18n.locale).toBe('ja'); });
    await waitFor(() => { expect(invalidate).toHaveBeenCalledTimes(1); });
    expect(document.documentElement.lang).toBe('ja');
  });

  it('沒有個人設定時依瀏覽器的語言', async () => {
    // Arrange
    browserSpeaks('fr-FR', 'en');

    // Act
    setup(exampleOwner);

    // Assert
    await waitFor(() => { expect(i18n.locale).toBe('fr'); });
  });

  it('瀏覽器的語言都不支援時用組織的預設', async () => {
    // Arrange
    browserSpeaks('pt-BR');

    // Act
    setup({ ...exampleOwner, organizationLocale: 'de' });

    // Assert
    await waitFor(() => { expect(i18n.locale).toBe('de'); });
  });

  it('已經是該用的語言時什麼都不做', async () => {
    // Arrange & Act
    const { invalidate } = setup(exampleOwner);

    // Assert
    await Promise.resolve();
    expect(i18n.locale).toBe('zh-Hant');
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('沒登入或登出時不換語言', async () => {
    // Arrange
    browserSpeaks('en');
    const { rerender, invalidate } = setup(null);

    // Act
    rerender({ user: null });

    // Assert
    await Promise.resolve();
    expect(i18n.locale).toBe('zh-Hant');
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('擬語系不被覆蓋', async () => {
    // Arrange
    await applyLocale('pseudo');

    // Act
    setup({ ...exampleOwner, localePreference: 'en' });

    // Assert
    await Promise.resolve();
    expect(i18n.locale).toBe('pseudo');
  });
});
