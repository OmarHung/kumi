import { render, screen } from '@testing-library/react';
import type { UseQueryResult } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { BlueprintPreview } from '../../api/types';
import { exampleBlueprintPreview } from '../../test/blueprintImport';
import { SourcePreview, isPreviewShown } from './SourcePreview';

function query(partial: { data?: BlueprintPreview; isFetching?: boolean; isError?: boolean }): UseQueryResult<BlueprintPreview> {
  return { data: undefined, isFetching: false, isError: false, ...partial } as UseQueryResult<BlueprintPreview>;
}

function renderPreview(result: UseQueryResult<BlueprintPreview>) {
  return render(<SourcePreview id="preview" query={result} subject="藍圖檔" submitIssues={[]} />);
}

describe('SourcePreview', () => {
  it('讀取中不用 role="status"，用一直在的 aria-live 區塊說，換成結果時那一句清掉', () => {
    // Arrange
    const { container, rerender } = renderPreview(query({}));
    const live = container.querySelector('[aria-live="polite"]');

    // Act
    rerender(<SourcePreview id="preview" query={query({ isFetching: true })} subject="藍圖檔" submitIssues={[]} />);
    const whileLoading = container.querySelector('[aria-live="polite"]');
    const spoken = whileLoading?.textContent;
    rerender(<SourcePreview id="preview" query={query({ data: exampleBlueprintPreview })} subject="藍圖檔" submitIssues={[]} />);

    // Assert
    expect(live).not.toBeNull();
    expect(whileLoading).toBe(live);
    expect(spoken).toBe('正在讀取藍圖…');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(container.querySelector('[aria-live="polite"]')?.textContent).toBe('');
  });

  it('已經有預覽時，視窗重新取得焦點的背景重抓不把預覽換成讀取中', () => {
    // Arrange & Act
    renderPreview(query({ data: exampleBlueprintPreview, isFetching: true }));

    // Assert
    expect(screen.getByText('嚴重度')).toBeInTheDocument();
    expect(screen.queryByText('正在讀取藍圖…')).not.toBeInTheDocument();
  });

  it('isPreviewShown：只有真的畫出預覽時才是 true', () => {
    expect(isPreviewShown(query({ data: exampleBlueprintPreview }), [])).toBe(true);
    expect(isPreviewShown(query({}), [])).toBe(false);
    expect(isPreviewShown(query({ isFetching: true }), [])).toBe(false);
    expect(isPreviewShown(query({ isError: true }), [])).toBe(false);
    expect(isPreviewShown(query({ data: exampleBlueprintPreview }), [{ path: '/x', message: 'm' }])).toBe(false);
  });
});
