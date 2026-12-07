import { describe, expect, it } from 'vitest';
import { computeBuildId } from './buildId';
import { buildIdPlugin, injectBuildMeta } from './buildIdPlugin';

const HTML = '<!doctype html><html><head><title>kumi</title></head><body></body></html>';

type Handler = (html: string, ctx: { bundle?: Record<string, unknown> }) => string | Promise<string>;

function handlerOf(): Handler {
  const hook = buildIdPlugin().transformIndexHtml as { handler: Handler };
  return hook.handler;
}

describe('buildIdPlugin', () => {
  it('沒有 bundle（開發伺服器）時不改 index.html', async () => {
    // Act
    const result = await handlerOf()(HTML, {});

    // Assert
    expect(result).toBe(HTML);
  });

  it('有 bundle 時在 </head> 前插入帶建置編號的 meta', async () => {
    // Arrange
    const files = ['assets/index-abc.js', 'assets/index-abc.css'];
    const id = await computeBuildId(files);

    // Act
    const result = await handlerOf()(HTML, { bundle: Object.fromEntries(files.map((name) => [name, {}])) });

    // Assert
    expect(result).toContain(`<meta name="kumi-build" content="${id}" />\n</head>`);
    expect(result.indexOf('<meta name="kumi-build"')).toBeLessThan(result.indexOf('</head>'));
  });
});

describe('injectBuildMeta', () => {
  it('只插入一個 meta、其餘內容不變', async () => {
    // Act
    const result = await injectBuildMeta(HTML, ['a.js']);

    // Assert
    expect(result.match(/kumi-build/g)).toHaveLength(1);
    expect(result.replace(/<meta name="kumi-build"[^>]*>\n/, '')).toBe(HTML);
  });
});
