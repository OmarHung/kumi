import { describe, expect, it } from 'vitest';
import { BLUEPRINT_FILE_MAX_BYTES, blueprintFormatOf, readBlueprintFile } from './readBlueprintFile';

function fileOf(parts: BlobPart[], name: string): File {
  return new File(parts, name, { type: '' });
}

describe('readBlueprintFile', () => {
  it('副檔名不分大小寫：.YAML、.Yml、.JSON 都認得', () => {
    expect([blueprintFormatOf('a.YAML'), blueprintFormatOf('a.Yml'), blueprintFormatOf('a.JSON'), blueprintFormatOf('a.txt')]).toEqual(['yaml', 'yaml', 'json', null]);
  });

  it('讀成原文與格式', async () => {
    const outcome = await readBlueprintFile(fileOf(['kind: x\n'], 'a.YML'));

    expect(outcome).toMatchObject({ ok: true, file: { name: 'a.YML', size: 8, blueprint: { text: 'kind: x\n', format: 'yaml' } } });
  });

  it('不認得的副檔名不讀', async () => {
    const outcome = await readBlueprintFile(fileOf(['x'], 'a.txt'));

    expect(outcome).toEqual({ ok: false, message: '只能選 .yaml、.yml 或 .json 的藍圖檔。' });
  });

  it('空檔說明是空的', async () => {
    const outcome = await readBlueprintFile(fileOf([], 'a.yaml'));

    expect(outcome).toEqual({ ok: false, message: '這個檔案是空的。' });
  });

  it('超過 1 MB 的檔案不讀', async () => {
    const outcome = await readBlueprintFile(fileOf([new Uint8Array(BLUEPRINT_FILE_MAX_BYTES + 1)], 'big.yaml'));

    expect(outcome.ok).toBe(false);
    expect(outcome.ok ? '' : outcome.message).toContain('超過上限 1 MB');
  });

  it('不是 UTF-8 的檔案說明請另存成 UTF-8', async () => {
    // 0xFF 0xFE 0x80 不是合法的 UTF-8 序列。
    const outcome = await readBlueprintFile(fileOf([new Uint8Array([0x61, 0xff, 0xfe, 0x80])], 'a.yaml'));

    expect(outcome).toEqual({ ok: false, message: '檔案不是 UTF-8 文字，請另存成 UTF-8 再選一次。' });
  });

  it('開頭的 BOM 讀得進來（讀出來的文字不帶 BOM）', async () => {
    const outcome = await readBlueprintFile(fileOf([new Uint8Array([0xef, 0xbb, 0xbf]), 'kind: x\n'], 'a.yaml'));

    expect(outcome.ok && outcome.file.blueprint.text).toBe('kind: x\n');
  });

  it('讀取失敗時說明檔案可能被鎖住', async () => {
    const file = fileOf(['x'], 'a.yaml');
    Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.reject(new Error('NotReadableError')) });

    const outcome = await readBlueprintFile(file);

    expect(outcome).toEqual({ ok: false, message: '讀不到這個檔案的內容，請確認檔案沒有被其他程式鎖住，再選一次。' });
  });
});
