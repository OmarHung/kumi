import { t } from '@lingui/core/macro';

export function cycleStartText(cycleName: string): string {
  return t`${cycleName} 開始`;
}

export function cycleEndText(cycleName: string): string {
  return t`${cycleName} 結束`;
}

/** 一天的項目清單名稱，heading 是「11 月 18 日（週三）」這種已經翻好的日期。 */
export function dayItemsLabel(heading: string): string {
  return t`${heading}的項目`;
}

export function todayHeading(heading: string): string {
  return t`${heading}（今天）`;
}
