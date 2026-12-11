/**
 * 被帶到的目標閃一下標多久（毫秒）：點通知捲到的那一則留言、行事曆按「今天」之後的今天那一格。
 * 和 CSS 的 --duration-target 同一個數字（features/item-page/CommentTargetStyles.test.ts 守著）；
 * 時間一到就拿掉標記，之後重畫、換月再換回來都不會再閃。
 */
export const TARGET_HIGHLIGHT_MS = 2400;
