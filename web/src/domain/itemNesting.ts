import type { Item } from '../api/types';

/**
 * 表格「子項目收在上層項目底下」的一列：畫面上看得到的列，照畫面的順序（docs/design/07-components.md 7.1「下層項目」）。
 * 只排已經載入的項目：上層沒載入（被篩掉、在還沒載入的頁）的下層留在自己的位置，當成最上層。
 */
export interface NestedRow {
  readonly item: Item;
  /** 第幾層：0 是最上層。 */
  readonly depth: number;
  /** 收在它底下的下層有幾個（已經載入的、直接的下層）。 */
  readonly childCount: number;
  /** 展開了：下層緊接著列在它後面。沒有下層的一律是 false。 */
  readonly isExpanded: boolean;
}

interface TreeNode {
  readonly item: Item;
  readonly depth: number;
  readonly children: readonly TreeNode[];
}

function byKeyOf(items: readonly Item[]): ReadonlyMap<string, Item> {
  return new Map(items.map((item) => [item.key, item]));
}

/** 上層的編號對到它的下層，照清單原本的順序；上層沒載入的不放進來（那一個是最上層）。 */
function childrenOf(items: readonly Item[], byKey: ReadonlyMap<string, Item>): ReadonlyMap<string, readonly Item[]> {
  const groups = new Map<string, Item[]>();
  items.forEach((item) => {
    if (item.parentKey === null || !byKey.has(item.parentKey)) return;
    groups.set(item.parentKey, [...(groups.get(item.parentKey) ?? []), item]);
  });
  return groups;
}

/**
 * 放在最上層：沒有上層、上層沒載入，或上下層成環（壞資料：後端擋著，但畫面不能卡住）。
 * 往上走到一個上層沒載入的項目就是有真正的最上層在上面，它不是。
 */
function isTopLevel(item: Item, byKey: ReadonlyMap<string, Item>): boolean {
  const visited = new Set([item.key]);
  let current = item;
  for (;;) {
    const parent = current.parentKey === null ? undefined : byKey.get(current.parentKey);
    if (parent === undefined) return current === item;
    if (visited.has(parent.key)) return true;
    visited.add(parent.key);
    current = parent;
  }
}

/** 整棵樹：照清單的順序走最上層，每個項目只放一次（成環時先走到的那一個當最上層）。 */
function buildTree(items: readonly Item[]): readonly TreeNode[] {
  const byKey = byKeyOf(items);
  const children = childrenOf(items, byKey);
  const placed = new Set<string>();
  const build = (item: Item, depth: number): TreeNode => {
    placed.add(item.key);
    const kids = (children.get(item.key) ?? []).flatMap((child) => (placed.has(child.key) ? [] : [build(child, depth + 1)]));
    return { item, depth, children: kids };
  };
  return items.flatMap((item) => (placed.has(item.key) || !isTopLevel(item, byKey) ? [] : [build(item, 0)]));
}

function visibleRows(nodes: readonly TreeNode[], expanded: ReadonlySet<string>): NestedRow[] {
  return nodes.flatMap((node) => {
    const isExpanded = node.children.length > 0 && expanded.has(node.item.key);
    const row: NestedRow = { item: node.item, depth: node.depth, childCount: node.children.length, isExpanded };
    return isExpanded ? [row, ...visibleRows(node.children, expanded)] : [row];
  });
}

/** 看得到的列：最上層照清單的順序，展開的上層後面緊接著它的下層（也照清單的順序）。expanded 是展開的上層的編號。 */
export function nestItems(items: readonly Item[], expanded: ReadonlySet<string>): readonly NestedRow[] {
  return visibleRows(buildTree(items), expanded);
}

/** 一個項目在載入的清單裡的上層，由近到遠；上層沒載入就停（成環時也停）。打開的項目要看得到，用它展開上層。 */
export function ancestorKeys(items: readonly Item[], itemKey: string): readonly string[] {
  const byKey = byKeyOf(items);
  const visited = new Set([itemKey]);
  const ancestors: string[] = [];
  let parentKey = byKey.get(itemKey)?.parentKey ?? null;
  while (parentKey !== null && byKey.has(parentKey) && !visited.has(parentKey)) {
    visited.add(parentKey);
    ancestors.push(parentKey);
    parentKey = byKey.get(parentKey)?.parentKey ?? null;
  }
  return ancestors;
}
