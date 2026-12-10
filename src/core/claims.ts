import type { BillItem, UserId } from './types.js';

/**
 * Claim semantics for a bill item. Pure functions, no I/O.
 *
 * Any number of people can claim an item; its cost is split evenly between them.
 * Items bought in quantity are expanded into one line per unit when the bill is created
 * (ocr/normalize.ts `expandUnits`), so "Cola ×10" is ten separately claimable lines.
 */

/** Distinct claimers in first-claim order (older bills may hold duplicate entries per user). */
export function claimersOf(item: BillItem): UserId[] {
  return [...new Set(item.claimedBy)];
}

/** One tap on the item by `userId`: toggles presence. Mutates `item.claimedBy`. */
export function tapClaim(item: BillItem, userId: UserId): 'added' | 'released' {
  if (item.claimedBy.includes(userId)) {
    item.claimedBy = item.claimedBy.filter((u) => u !== userId);
    return 'released';
  }
  item.claimedBy = [...item.claimedBy, userId];
  return 'added';
}
