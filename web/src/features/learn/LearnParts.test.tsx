import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CompareTable, KumiTip, LearnSection, References, type Reference } from './LearnParts';

const VIDEO: Reference = {
  key: 'video',
  title: '範例影片',
  url: 'https://www.example.com/video',
  kind: 'video',
  source: '範例頻道',
  language: '英文',
  length: '約 10 分鐘',
  description: '看完知道範例是什麼。',
};

const GUIDE: Reference = {
  key: 'guide',
  title: '範例指南',
  url: 'https://www.example.com/guide',
  kind: 'guide',
  source: '範例組織',
  language: '繁體中文',
  description: '官方的說法。',
};

describe('學習中心的零件', () => {
  it('一節的標題上方標出入門、進階或在 Kumi 裡，但地標的名稱只有標題', () => {
    // Arrange / Act
    render(
      <MemoryRouter>
        <LearnSection id="roles" title="2. 三個角色" level="advanced">
          <p>內容</p>
        </LearnSection>
      </MemoryRouter>,
    );

    // Assert
    const region = screen.getByRole('region', { name: '2. 三個角色' });
    expect(within(region).getByText('進階')).toBeInTheDocument();
    expect(region).toHaveAttribute('id', 'roles');
  });

  it('不分深淺的節（延伸閱讀）不標小字', () => {
    // Arrange / Act
    render(
      <MemoryRouter>
        <LearnSection id="references" title="延伸閱讀">
          <p>內容</p>
        </LearnSection>
      </MemoryRouter>,
    );

    // Assert
    const region = screen.getByRole('region', { name: '延伸閱讀' });
    expect(within(region).queryByText('入門')).not.toBeInTheDocument();
    expect(region.querySelector('p')).toHaveTextContent('內容');
  });

  it('「在 Kumi 裡」是有名稱的提示，標誌是裝飾', () => {
    // Arrange / Act
    render(
      <KumiTip>
        <p>選「Scrum 衝刺」模板。</p>
      </KumiTip>,
    );

    // Assert
    const note = screen.getByRole('note', { name: '在 Kumi 裡' });
    expect(within(note).getByText('選「Scrum 衝刺」模板。')).toBeInTheDocument();
    expect(note.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('延伸閱讀：每一筆另開新分頁，下面寫類型、來源、語言與長度', () => {
    // Arrange / Act
    render(<References items={[VIDEO, GUIDE]} />);

    // Assert
    const list = screen.getByRole('list', { name: '延伸閱讀' });
    const link = within(list).getByRole('link', { name: '範例影片（另開新分頁）' });
    expect(link).toHaveAttribute('href', 'https://www.example.com/video');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(list).getByText('影片 · 範例頻道 · 英文 · 約 10 分鐘')).toBeInTheDocument();
    expect(within(list).getByText('官方指南 · 範例組織 · 繁體中文')).toBeInTheDocument();
  });

  it('比較表：可以聚焦捲動的框，第一欄是列的表頭', () => {
    // Arrange / Act
    render(
      <CompareTable
        caption="三種方式比一比"
        columns={['比較項目', '看板', 'Scrum']}
        rows={[{ key: 'rhythm', cells: ['節奏', '持續流動', '固定的衝刺'] }]}
      />,
    );

    // Assert
    const region = screen.getByRole('region', { name: '三種方式比一比' });
    expect(region).toHaveAttribute('tabindex', '0');
    const table = within(region).getByRole('table', { name: '三種方式比一比' });
    expect(within(table).getByRole('rowheader', { name: '節奏' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Scrum' })).toBeInTheDocument();
  });
});
