import { t } from '@lingui/core/macro';
import { useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useLocation } from 'react-router';
import { dismissStaleBuild, useStaleBuild } from '../../api/buildStatus';
import { PRODUCT_NAME } from '../../config/product';
import { Button } from '../../components/Button/Button';
import { INERT_EXEMPT_ATTRIBUTE } from '../../components/Dialog/inertExempt';
import { SUPPORTS_TOP_LAYER, useTopLayer } from '../../components/Floating/useTopLayer';
import { Notice } from '../../components/Notice/Notice';
import { reloadPage } from '../../lib/reloadPage';
import { isFocusLost } from '../../lib/updateThenFocus';
import { useToastHost } from '../notification-toasts/useToastHost';
import styles from './StaleBuildNotice.module.css';

// 「版本與升級」頁在升級完成時自己有「重新整理頁面」的提示，不在那一頁重複說同一件事。
const SYSTEM_PATH = '/system';
const MAIN_CONTENT_ID = 'main-content';

/**
 * 焦點在提示上時按「稍後」，提示拿掉後焦點會掉回頁面本體：對話框開著時 Tab 會跑到背景。
 * 放回提示所在的對話框（外框可以聚焦），沒有對話框就放到頁面的主要內容（和新通知的提示同一個做法）。
 */
function dismissKeepingFocus(layer: HTMLElement | null, host: HTMLElement): void {
  const hadFocus = layer?.contains(document.activeElement) === true;
  flushSync(dismissStaleBuild);
  if (!hadFocus || !isFocusLost()) return;
  (host === document.body ? document.getElementById(MAIN_CONTENT_ID) : host)?.focus();
}

function Card({ onLater }: { onLater: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // 和新通知的提示一樣放進 top layer：項目的浮動視窗開著時也看得到。
  useTopLayer(ref);
  return (
    <div ref={ref} popover={SUPPORTS_TOP_LAYER ? 'manual' : undefined} className={styles.card}>
      <Notice
        tone="info"
        role="none"
        className={styles.notice}
        actions={
          <>
            <Button variant="primary" size="sm" onClick={reloadPage}>
              {t`重新整理`}
            </Button>
            <Button variant="ghost" size="sm" onClick={onLater}>
              {t({ message: '稍後', comment: '按鈕：先不重新整理，晚點再說' })}
            </Button>
          </>
        }
      >
        {t`${PRODUCT_NAME} 已經更新了。重新整理這個頁面，才會用到新的版本。`}
      </Notice>
    </div>
  );
}

/**
 * 升級或重新部署之後，還開著的分頁跑的是舊的網頁程式：伺服器回應的建置編號（X-Kumi-Build）和這個頁面載入時的不同，就在畫面上緣浮出提示。
 * 浮動、不推動版面、不搶焦點；上緣是為了不和右下角的新通知與 AI 助理按鈕疊在一起。
 * 整層用 createPortal 放進 body（有 aria-modal 的視窗開著時放進最上面那個，useToastHost）並帶 INERT_EXEMPT_ATTRIBUTE：
 * 對話框、項目的浮動視窗開著時背後是 inert，放在外面會看得到點不到、報讀走不到。確認類的對話框開著時照常顯示
 * （不像新通知提示那樣讓位）：這是持續的提示、不是一閃即逝，錯過了就沒有下一次；它在畫面上緣，不會蓋住對話框右下的按鈕。
 * 外層的 live region 一直掛著、內容才後來出現：報讀軟體才唸得到。用 aria-live 而不是 role="status"（和新通知的提示同一個理由）：
 * 頁面上別的地方的送出結果也是 status，報讀與測試都用角色找單一的那一個。
 * 「重新整理」有未存的修改時，瀏覽器照既有的離開提醒（useBeforeUnloadWarning）問。
 */
export function StaleBuildNotice() {
  const { isStale } = useStaleBuild();
  const { pathname } = useLocation();
  const isShown = isStale && !pathname.startsWith(SYSTEM_PATH);
  const host = useToastHost();
  const layerRef = useRef<HTMLDivElement>(null);
  const handleLater = () => {
    dismissKeepingFocus(layerRef.current, host);
  };
  return createPortal(
    <div ref={layerRef} {...{ [INERT_EXEMPT_ATTRIBUTE]: '' }} aria-live="polite" aria-atomic="true" className={styles.layer}>
      {isShown && <Card onLater={handleLater} />}
    </div>,
    host,
  );
}
