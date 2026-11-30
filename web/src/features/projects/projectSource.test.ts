import { describe, expect, it } from 'vitest';
import { previewSourceIdOf, type SourceChoice } from './projectSource';

const base: SourceChoice = { kind: 'blueprint', template: 'blank', blueprint: null, blueprintId: null, copyFrom: '', includeExamples: false };

describe('previewSourceIdOf', () => {
  it('藍圖檔的識別是讀檔時的識別，不含檔案的文字', () => {
    // Arrange
    const choice: SourceChoice = { ...base, blueprint: { text: 'apiVersion: secret-looking-text', format: 'yaml' }, blueprintId: 'a.yaml:10:1:1' };

    // Act
    const id = previewSourceIdOf(choice);

    // Assert
    expect(id).toBe('file:a.yaml:10:1:1');
    expect(id).not.toContain('secret');
  });

  it('複製專案的識別是來源專案的代號；還沒選好或是模板都是 null', () => {
    expect(previewSourceIdOf({ ...base, kind: 'copy', copyFrom: 'WEB' })).toBe('copy:WEB');
    expect(previewSourceIdOf({ ...base, kind: 'copy' })).toBeNull();
    expect(previewSourceIdOf(base)).toBeNull();
    expect(previewSourceIdOf({ ...base, kind: 'template' })).toBeNull();
  });
});
