import { describe, expect, it } from 'vitest';
import { withoutRepeatedTitle } from './releaseNotes';

describe('withoutRepeatedTitle', () => {
  it.each([
    ['# Kumi 0.2.0\n\n- 改動', '- 改動'],
    ['\n## v0.2.0 版本說明\n- 改動', '- 改動'],
    ['### 0.2.0\n\n\n內文', '內文'],
  ])('開頭的標題寫著這個版本號：拿掉（%j）', (notes, expected) => {
    expect(withoutRepeatedTitle(notes, '0.2.0')).toBe(expected);
  });

  it.each([
    ['## 新功能\n\n- 改動'],
    ['- 改動\n\n## Kumi 0.2.0'],
    ['## Kumi 0.2.0.1 預覽\n- 改動'],
    ['## Kumi 10.2.0\n- 改動'],
  ])('開頭不是寫這個版本的標題：原樣（%j）', (notes) => {
    expect(withoutRepeatedTitle(notes, '0.2.0')).toBe(notes);
  });
});
