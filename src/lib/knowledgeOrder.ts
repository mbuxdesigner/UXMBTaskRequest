import type { KnowledgeItemMeta } from "../types/knowledge.ts"

/**
 * Sort pinned Knowledge Hub items by explicit `pinnedOrder` ascending,
 * placing ordered items before legacy items without `pinnedOrder`, and
 * falling back to `pinnedAt` / `updatedAt` descending.
 */
export function sortPinnedKnowledgeItems<
  T extends Pick<KnowledgeItemMeta, "id" | "pinnedOrder" | "pinnedAt" | "updatedAt">,
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aHas = typeof a.pinnedOrder === "number" && Number.isFinite(a.pinnedOrder)
    const bHas = typeof b.pinnedOrder === "number" && Number.isFinite(b.pinnedOrder)
    if (aHas && bHas && a.pinnedOrder !== b.pinnedOrder) {
      return (a.pinnedOrder as number) - (b.pinnedOrder as number)
    }
    if (aHas !== bHas) return aHas ? -1 : 1
    return String(b.pinnedAt || b.updatedAt || "").localeCompare(
      String(a.pinnedAt || a.updatedAt || ""),
    )
  })
}

/**
 * Move `draggedId` to the position of `targetId` in `ids`.
 */
export function reorderIdsByDrag(
  ids: string[],
  draggedId: string,
  targetId: string,
): string[] {
  const fromIdx = ids.indexOf(draggedId)
  const toIdx = ids.indexOf(targetId)
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return ids
  const next = [...ids]
  const [moved] = next.splice(fromIdx, 1)
  next.splice(toIdx, 0, moved)
  return next
}

/**
 * Compute the `pinnedOrder` for a newly pinned item so it appears first.
 */
export function computeNextPinOrder(
  items: Array<Pick<KnowledgeItemMeta, "pinned" | "pinnedOrder">>,
): number {
  let minOrder = Infinity
  for (const item of items) {
    if (
      item.pinned &&
      typeof item.pinnedOrder === "number" &&
      Number.isFinite(item.pinnedOrder)
    ) {
      if (item.pinnedOrder < minOrder) minOrder = item.pinnedOrder
    }
  }
  return Number.isFinite(minOrder) ? minOrder - 1 : 0
}
