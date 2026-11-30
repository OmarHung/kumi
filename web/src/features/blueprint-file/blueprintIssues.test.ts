import { describe, expect, it } from 'vitest';
import { ApiError } from '../../api/http';
import { FILE_ISSUE_LABEL, splitBlueprintIssues } from './blueprintIssues';

function failure(code: string, details: readonly { code: string; path: string | null; message: string }[]) {
  return new ApiError({ status: 422, code, message: '失敗', details });
}

describe('splitBlueprintIssues', () => {
  it('讀檔階段的問題（路徑是空字串）算藍圖檔的問題，顯示成「整份檔案」', () => {
    // Arrange
    const error = failure('project.blueprint_invalid', [{ code: 'document.syntax', path: '', message: 'YAML 語法錯誤，在第 3 行第 1 欄。' }]);

    // Act
    const { issues, rest } = splitBlueprintIssues(error);

    // Assert
    expect(issues).toEqual([{ path: '', message: 'YAML 語法錯誤，在第 3 行第 1 欄。' }]);
    expect(rest).toBeNull();
    expect(FILE_ISSUE_LABEL).toBe('整份檔案');
  });

  it('沒有路徑（null）的問題不是藍圖檔的問題，留給表單', () => {
    // Arrange
    const error = failure('project.name_required', [{ code: 'project.name_required', path: null, message: '請輸入名稱。' }]);

    // Act
    const { issues, rest } = splitBlueprintIssues(error);

    // Assert
    expect(issues).toEqual([]);
    expect(rest).toBe(error);
  });

  it('匯入摘要的問題（/summary）不是藍圖檔的問題，即使整份是 changeset.invalid', () => {
    // Arrange
    const error = failure('changeset.invalid', [
      { code: 'changeset.summary_too_long', path: '/summary', message: '摘要太長。' },
      { code: 'blueprint.invalid', path: '/workflows/0', message: '流程壞了。' },
    ]);

    // Act
    const { issues, rest } = splitBlueprintIssues(error);

    // Assert
    expect(issues).toEqual([{ path: '/workflows/0', message: '流程壞了。' }]);
    expect(rest).toBeInstanceOf(ApiError);
    expect((rest as ApiError).details).toEqual([{ code: 'changeset.summary_too_long', path: '/summary', message: '摘要太長。' }]);
  });
});
