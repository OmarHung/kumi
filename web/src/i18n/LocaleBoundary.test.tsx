import { i18n } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { I18nProvider } from '@lingui/react';
import { act, render, screen } from '@testing-library/react';
import { memo, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { LocaleBoundary } from './LocaleBoundary';

const SAVE = msg`儲存`;
const SOURCE = 'zh-Hant';

// 沒有訂閱語系、又被 memo 擋住重繪的元件：沒有 LocaleBoundary 就不會換字。
const Label = memo(function Label() {
  const [mountedWith] = useState(() => i18n.locale);
  return (
    <span>
      {i18n._(SAVE)}／{mountedWith}
    </span>
  );
});

describe('LocaleBoundary', () => {
  afterEach(() => {
    act(() => {
      i18n.activate(SOURCE);
    });
  });

  it('換語系時底下整棵重新掛載，沒有訂閱語系的元件也換成新語系的字', () => {
    // Arrange
    i18n.load('en', { [SAVE.id]: 'Save' });
    render(
      <I18nProvider i18n={i18n}>
        <LocaleBoundary>
          <Label />
        </LocaleBoundary>
      </I18nProvider>,
    );
    expect(screen.getByText(`儲存／${SOURCE}`)).toBeInTheDocument();

    // Act
    act(() => {
      i18n.activate('en');
    });

    // Assert
    expect(screen.getByText('Save／en')).toBeInTheDocument();
  });
});
