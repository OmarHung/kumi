import { createContext, use, type ReactNode } from 'react';
import type { NestedRow } from '../../domain/itemNesting';

/** 標題格要知道的：這一列在第幾層、有幾個下層、展開了沒有，與展開、收起的方法。 */
export interface RowNesting {
  readonly row: NestedRow;
  readonly toggle: (itemKey: string) => void;
}

interface NestingValue {
  readonly rows: ReadonlyMap<string, NestedRow>;
  readonly toggle: (itemKey: string) => void;
}

const NestingContext = createContext<NestingValue | null>(null);

/** 收在上層底下時由表格提供；沒有提供（一個項目一列）時標題格照原本的樣子。 */
export function NestingProvider({ value, children }: { readonly value: NestingValue | null; readonly children: ReactNode }) {
  return <NestingContext value={value}>{children}</NestingContext>;
}

export function useRowNesting(itemKey: string): RowNesting | null {
  const value = use(NestingContext);
  const row = value?.rows.get(itemKey);
  return value === null || row === undefined ? null : { row, toggle: value.toggle };
}
