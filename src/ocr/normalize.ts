import { allocate } from '../core/money.js';
import type { ParsedBill, ParsedItem } from './schema.js';

/**
 * OCR sometimes files the same receipt line under two heads — e.g. a 10% "надбавка"
 * reported as both serviceFeeAbs and discountAbs, which then cancel out. The printed
 * grand total is the most reliable number on a receipt, so we pick the combination of
 * (fee, discount) that lands closest to it. Ties keep what the model said.
 */
export function normalizeParsed(parsed: ParsedBill): ParsedBill {
  const itemsSum = parsed.items.reduce((s, i) => s + i.amount, 0);

  const feeOptions: Array<{ abs: number | null; pct: number | null }> = [
    { abs: parsed.serviceFeeAbs, pct: parsed.serviceFeePct }, // as reported
  ];
  if (parsed.serviceFeeAbs != null && parsed.serviceFeePct != null) {
    feeOptions.push({ abs: null, pct: parsed.serviceFeePct }); // trust the percent instead
  }
  if (parsed.serviceFeeAbs != null || parsed.serviceFeePct != null) {
    feeOptions.push({ abs: null, pct: null }); // no fee at all
  }

  const discountOptions: Array<number | null> = [parsed.discountAbs];
  if (parsed.discountAbs != null) discountOptions.push(null);

  // A tax that prices already include, misreported as added on top, shows up as an overshoot.
  const taxOptions: Array<number | null> = [parsed.taxAbs];
  if (parsed.taxAbs != null) taxOptions.push(null);

  let best: { fee: (typeof feeOptions)[number]; discount: number | null; tax: number | null; gap: number } = {
    fee: feeOptions[0]!,
    discount: parsed.discountAbs,
    tax: parsed.taxAbs,
    gap: Infinity,
  };
  for (const tax of taxOptions) {
    for (const fee of feeOptions) {
      const feeAmount = fee.abs ?? (fee.pct != null ? Math.round((itemsSum * fee.pct) / 100) : 0);
      for (const discount of discountOptions) {
        const gap = Math.abs(itemsSum + (tax ?? 0) + feeAmount - (discount ?? 0) - parsed.total);
        if (gap < best.gap) best = { fee, discount, tax, gap };
      }
    }
  }

  return {
    ...parsed,
    serviceFeeAbs: best.fee.abs,
    serviceFeePct: best.fee.pct,
    discountAbs: best.discount,
    taxAbs: best.tax,
  };
}

/** An inline keyboard holds ≤100 buttons: two per item line plus four controls. */
export const MAX_ITEM_LINES = 48;

/**
 * "Gold ×2" becomes "Gold 1", "Gold 2" — one claimable line per unit, so each can go to
 * different people. If that would overflow the keyboard the receipt is left as printed
 * (the grouped line is still claimable by anyone and split between its claimers).
 */
export function expandUnits(items: ParsedItem[]): ParsedItem[] {
  const isMulti = (it: ParsedItem) => Number.isInteger(it.qty) && it.qty > 1;
  const lines = items.reduce((n, it) => n + (isMulti(it) ? it.qty : 1), 0);
  if (lines > MAX_ITEM_LINES) return items;

  return items.flatMap((it) => {
    if (!isMulti(it)) return [it];
    const amounts = allocate(it.amount, Array.from({ length: it.qty }, () => 1));
    return amounts.map((amount, i) => ({ title: `${it.title} ${i + 1}`, qty: 1, unitPrice: amount, amount }));
  });
}
