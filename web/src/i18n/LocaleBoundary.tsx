import { useLingui } from '@lingui/react';
import { Fragment, type ReactNode } from 'react';

/**
 * 語系一換，底下整棵重新掛載。I18nProvider 只讓讀了 context 的元件重繪；
 * 元件外的函式（`@lingui/core/macro` 的 `t`、`lazyLabels`）讀的是全域的 i18n，
 * 被 memo 擋住或沒訂閱語系的元件不會換字。換語系只發生在使用者自己切換的那一刻，
 * 重新掛載的代價（沒存的輸入消失）可以接受；查詢的快取在外面，不受影響。
 */
export function LocaleBoundary({ children }: { readonly children: ReactNode }) {
  const { i18n } = useLingui();
  return <Fragment key={i18n.locale}>{children}</Fragment>;
}
