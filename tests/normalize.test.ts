import { describe, expect, it } from 'vitest';
import { MAX_ITEM_LINES, expandUnits, normalizeParsed } from '../src/ocr/normalize.js';
import type { ParsedBill } from '../src/ocr/schema.js';

const parsed = (over: Partial<ParsedBill>): ParsedBill => ({
  items: [
    { title: 'A', qty: 1, unitPrice: 30000, amount: 30000 },
    { title: 'B', qty: 2, unitPrice: 4095, amount: 8190 },
  ], // 38190
  serviceFeePct: null,
  serviceFeeAbs: null,
  discountAbs: null,
  taxAbs: null,
  total: 38190,
  currency: 'KZT',
  notes: null,
  ...over,
});

describe('normalizeParsed', () => {
  it('drops a discount that merely mirrors the service fee', () => {
    // Real case: "Надбавка обслуживание 10%" 5819 was filed as both fee and discount.
    const p = parsed({ serviceFeePct: 10, serviceFeeAbs: 5819, discountAbs: 5819, total: 38190 + 5819 });
    const n = normalizeParsed(p);
    expect(n.discountAbs).toBeNull();
    expect(n.serviceFeeAbs).toBe(5819);
  });

  it('keeps fee and discount when they explain the total', () => {
    const p = parsed({ serviceFeeAbs: 3819, discountAbs: 2000, total: 38190 + 3819 - 2000 });
    expect(normalizeParsed(p)).toEqual(p);
  });

  it('prefers the percent when the absolute fee is misread', () => {
    const p = parsed({ serviceFeePct: 10, serviceFeeAbs: 58190, total: 38190 + 3819 });
    const n = normalizeParsed(p);
    expect(n.serviceFeeAbs).toBeNull();
    expect(n.serviceFeePct).toBe(10);
  });

  it('drops a phantom fee when items alone match the total', () => {
    const p = parsed({ serviceFeeAbs: 5000, total: 38190 });
    expect(normalizeParsed(p).serviceFeeAbs).toBeNull();
  });

  it('leaves an unexplained total alone (nothing to choose from)', () => {
    const p = parsed({ total: 40000 });
    expect(normalizeParsed(p)).toEqual(p);
  });
});

describe('normalizeParsed — taxes', () => {
  it('keeps a tax added on top when it explains the total (Colombian receipt: INC + Propina)', () => {
    // Neto 452 100 + INC 36 168 + Propina 45 210 = 533 478
    const p = parsed({
      items: [{ title: 'Всё', qty: 1, unitPrice: 452100, amount: 452100 }],
      taxAbs: 36168,
      serviceFeeAbs: 45210,
      total: 533478,
      currency: 'COP',
    });
    expect(normalizeParsed(p)).toEqual(p);
  });

  it('drops a tax the prices already include', () => {
    const p = parsed({ taxAbs: 4092, total: 38190 });
    expect(normalizeParsed(p).taxAbs).toBeNull();
  });
});

describe('expandUnits', () => {
  it('turns "Gold ×2" into "Gold 1" and "Gold 2", keeping the line total exact', () => {
    const out = expandUnits([
      { title: 'Gold', qty: 2, unitPrice: 1500, amount: 3000 },
      { title: 'Вода', qty: 3, unitPrice: 333, amount: 1000 },
      { title: 'Стейк', qty: 1, unitPrice: 9000, amount: 9000 },
    ]);
    expect(out.map((i) => i.title)).toEqual(['Gold 1', 'Gold 2', 'Вода 1', 'Вода 2', 'Вода 3', 'Стейк']);
    expect(out.slice(0, 2).map((i) => i.amount)).toEqual([1500, 1500]);
    expect(out.slice(2, 5).map((i) => i.amount)).toEqual([334, 333, 333]);
    expect(out.every((i) => i.qty === 1)).toBe(true);
  });

  it('leaves fractional quantities alone', () => {
    const items = [{ title: 'Мясо', qty: 0.35, unitPrice: 20000, amount: 7000 }];
    expect(expandUnits(items)).toEqual(items);
  });

  it('keeps the receipt as printed when expanding would overflow the keyboard', () => {
    const items = [{ title: 'Шот', qty: MAX_ITEM_LINES + 1, unitPrice: 100, amount: 100 * (MAX_ITEM_LINES + 1) }];
    expect(expandUnits(items)).toEqual(items);
  });
});
