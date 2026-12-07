import type { Plugin } from 'vite';
import { BUILD_META_NAME, computeBuildId } from './buildId.ts';

/** 把建置編號的 meta 插進 index.html 的 </head> 前面。獨立成函式是為了能單獨測。 */
export async function injectBuildMeta(html: string, fileNames: readonly string[]): Promise<string> {
  const id = await computeBuildId(fileNames);
  return html.replace('</head>', `<meta name="${BUILD_META_NAME}" content="${id}" />\n</head>`);
}

/**
 * 建置編號：升級後還開著的舊分頁靠它知道伺服器換版了（伺服器在 /v1 的回應帶 X-Kumi-Build，值取自這個 meta）。
 * 開發伺服器沒有 bundle，不寫：整個功能關著。
 */
export function buildIdPlugin(): Plugin {
  return {
    name: 'kumi-build-id',
    transformIndexHtml: {
      order: 'post',
      handler: (html, ctx) => (ctx.bundle === undefined ? html : injectBuildMeta(html, Object.keys(ctx.bundle))),
    },
  };
}
