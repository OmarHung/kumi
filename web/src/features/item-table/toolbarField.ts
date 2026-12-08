import type { FieldSize } from '../../components/Field/Field';

/**
 * 工具列與表格上方那一列、意思自己說得清楚的欄位（docs/DESIGN.md 6.1、第 5 節）：搜尋框、分組、快速新增。
 * 控制項矮一號（--control-height-sm），標籤視覺上隱藏、名稱照舊，意思由選項文字（「依狀態分組」）、提示文字與圖示帶出來。
 * 篩選條件不用它，用下面的 toolbarFilterProps（名稱看得到）。表單、浮層、對話框裡的欄位也不用（標籤看得到、高度是一般的）。
 */
export interface ToolbarFieldProps {
  readonly isToolbar?: boolean;
}

export function toolbarFieldProps(isToolbar: boolean | undefined): { readonly size?: FieldSize; readonly isLabelHidden?: boolean } {
  return isToolbar === true ? { size: 'sm', isLabelHidden: true } : {};
}

/**
 * 篩選列上的條件（類型、狀態、負責人、建立者、到期、優先度、週期、里程碑、網站、自訂欄位）與看板的流程：
 * 矮一號，名稱是下拉上方的一行小字。選到的值看不出是哪一個條件（負責人與建立者並排時兩個都是「所有人」，
 * 2026-12-08 使用者回報），所以名稱要看得到。浮層與窄螢幕的「篩選」裡照舊是一般的標籤。
 */
export function toolbarFilterProps(isToolbar: boolean | undefined): { readonly size?: FieldSize; readonly isLabelCaption?: boolean } {
  return isToolbar === true ? { size: 'sm', isLabelCaption: true } : {};
}
