import { createCompiledCatalog } from '@lingui/cli/api';
import { getConfig } from '@lingui/conf';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import linguiConfig from '../../lingui.config.ts';

// 原文是中文時，擬語系的轉換不會動漢字：靠前後綴才看得出哪些字串有經過語系檔。
function compilePseudo(message) {
  const config = getConfig({ configPath: resolve(import.meta.dirname, '../../lingui.config.ts'), skipValidation: true });
  const pseudo = config.pseudoLocale.find((item) => item.locale === 'pseudo');
  const { source } = createCompiledCatalog('pseudo', { id: message }, {
    namespace: 'es',
    pseudoLocale: pseudo?.locale,
    pseudoLocaleOptions: pseudo?.options,
  });
  return source;
}

describe('擬語系設定', () => {
  it('每一句前後加上 ⟦ ⟧', () => {
    // Arrange & Act
    const compiled = compilePseudo('儲存');

    // Assert
    expect(compiled).toContain('⟦');
    expect(compiled).toContain('⟧');
  });

  it('佔位符維持原樣', () => {
    // Arrange & Act
    const compiled = compilePseudo('共 {count} 個');

    // Assert
    expect(compiled).toContain('⟦');
    expect(compiled).toContain('count');
  });

  it('設定檔仍把 pseudo 列在語系裡', () => {
    // Assert
    expect(linguiConfig.locales).toContain('pseudo');
  });
});
