import { describe, expect, it } from 'vitest';
import { reconcile, splitBill } from '../src/core/split.js';
import type { Bill, BillItem } from '../src/core/types.js';

const item = (idx: number, title: string, amount: number, extra: Partial<BillItem> = {}): BillItem => ({
  idx,
  title,
  qty: 1,
  unitPrice: amount,
  amount,
  shared: false,
  claimedBy: [],
  ...extra,
});

const baseBill = (over: Partial<Bill> = {}): Bill => ({
  id: 'b1',
  chatId: -1,
  createdBy: 'beke',
  createdAt: 0,
  status: 'assigning',
  mode: 'itemized',
  currency: '₸',
  participants: [
    { userId: 'beke', displayName: 'Беке' },
    { userId: 'aidar', displayName: 'Айдар' },
    { userId: 'daniyar', displayName: 'Данияр' },
  ],
  items: [],
  total: 0,
  ...over,
});

const byUser = (r: ReturnType<typeof splitBill>) =>
  Object.fromEntries(r.settlements.map((s) => [s.userId, s.amount]));

describe('equal mode', () => {
  it('splits subtotal + service evenly', () => {
    const bill = baseBill({
      mode: 'equal',
      items: [item(1, 'Стейк', 25000), item(2, 'Цезарь', 4500), item(3, 'Кальян', 8000)],
      serviceFeePct: 10,
      total: 41250,
    });
    const r = splitBill(bill);
    expect(r.subtotal).toBe(37500);
    expect(r.serviceFee).toBe(3750);
    expect(r.total).toBe(41250);
    expect(reconcile(bill, r)).toBe(0);
    expect(byUser(r)).toEqual({ beke: 13750, aidar: 13750, daniyar: 13750 });
  });
});

describe('itemized mode', () => {
  it('assigns claimed items to claimers and shared items to everyone', () => {
    const bill = baseBill({
      items: [
        item(1, 'Стейк', 25000, { claimedBy: ['beke'] }),
        item(2, 'Цезарь', 4500, { claimedBy: ['aidar'] }),
        item(3, 'Кальян', 9000, { shared: true }),
        item(4, 'Кола', 1800, { claimedBy: ['aidar', 'daniyar'] }),
      ],
      total: 40300,
    });
    const r = splitBill(bill);
    expect(byUser(r)).toEqual({
      beke: 25000 + 3000,
      aidar: 4500 + 3000 + 900,
      daniyar: 3000 + 900,
    });
    expect(r.total).toBe(40300);
    expect(r.unclaimedItemIdx).toEqual([]);
  });

  it('distributes service fee proportionally, not equally', () => {
    const bill = baseBill({
      participants: [
        { userId: 'a', displayName: 'A' },
        { userId: 'b', displayName: 'B' },
      ],
      items: [item(1, 'Стейк', 30000, { claimedBy: ['a'] }), item(2, 'Кофе', 1000, { claimedBy: ['b'] })],
      serviceFeePct: 10,
      total: 34100,
    });
    const r = splitBill(bill);
    const a = r.settlements.find((s) => s.userId === 'a')!;
    const b = r.settlements.find((s) => s.userId === 'b')!;
    expect(a.adjustments).toBe(3000);
    expect(b.adjustments).toBe(100);
    expect(r.total).toBe(34100);
  });

  it('treats unclaimed items as shared and reports them', () => {
    const bill = baseBill({
      items: [item(1, 'Стейк', 25000, { claimedBy: ['beke'] }), item(2, 'Хлеб', 900)],
      total: 25900,
    });
    const r = splitBill(bill);
    expect(r.unclaimedItemIdx).toEqual([2]);
    expect(byUser(r)).toEqual({ beke: 25300, aidar: 300, daniyar: 300 });
  });

  it('ignores claims from non-participants', () => {
    const bill = baseBill({
      items: [item(1, 'Стейк', 3000, { claimedBy: ['stranger'] })],
      total: 3000,
    });
    const r = splitBill(bill);
    expect(r.unclaimedItemIdx).toEqual([1]);
    expect(r.total).toBe(3000);
  });

  it('applies absolute service fee, tip and discount with exact sum', () => {
    const bill = baseBill({
      items: [item(1, 'A', 10001, { claimedBy: ['beke', 'aidar', 'daniyar'] })],
      serviceFeeAbs: 1000,
      tipPct: 5,
      discountAbs: 500,
      total: 10001 + 1000 + 500 - 500,
    });
    const r = splitBill(bill);
    expect(r.tip).toBe(500);
    expect(r.total).toBe(11001);
    expect(reconcile(bill, r)).toBe(0);
  });

  it('throws with no participants', () => {
    expect(() => splitBill(baseBill({ participants: [] }))).toThrow();
  });
});

describe('receipt total gap', () => {
  it('splits a small unexplained surplus equally so the sum matches the receipt', () => {
    // items 30000 + fee 3000 = 33000 explained, receipt says 33900 → 900 extra → 300 each
    const bill = baseBill({
      items: [item(1, 'Стейк', 30000, { claimedBy: ['beke'] })],
      serviceFeePct: 10,
      total: 33900,
    });
    const r = splitBill(bill);
    expect(r.gap).toBe(900);
    expect(r.gapAbsorbed).toBe(true);
    expect(r.total).toBe(33900);
    expect(reconcile(bill, r)).toBe(0);
    expect(byUser(r)).toEqual({ beke: 33300, aidar: 300, daniyar: 300 });
  });

  it('absorbs a small shortfall the same way', () => {
    const bill = baseBill({ items: [item(1, 'Стейк', 30000, { claimedBy: ['beke'] })], total: 29700 });
    const r = splitBill(bill);
    expect(r.gap).toBe(-300);
    expect(byUser(r)).toEqual({ beke: 29900, aidar: -100, daniyar: -100 });
    expect(r.total).toBe(29700);
  });

  it('leaves a huge gap visible instead of splitting it (total probably misread)', () => {
    const bill = baseBill({ items: [item(1, 'Стейк', 30000, { claimedBy: ['beke'] })], total: 300000 });
    const r = splitBill(bill);
    expect(r.gapAbsorbed).toBe(false);
    expect(r.total).toBe(30000);
    expect(reconcile(bill, r)).toBe(270000);
  });

  it('reports no gap when everything adds up', () => {
    const bill = baseBill({ items: [item(1, 'Стейк', 30000, { claimedBy: ['beke'] })], total: 30000 });
    const r = splitBill(bill);
    expect(r.gap).toBe(0);
    expect(r.gapAbsorbed).toBe(false);
  });
});

describe('several claimers on one item', () => {
  const people = ['a', 'b', 'c', 'd', 'e'].map((userId) => ({ userId, displayName: userId.toUpperCase() }));

  it('splits a hookah between five people', () => {
    const bill = baseBill({
      participants: people,
      items: [item(1, 'Кальян', 10000, { claimedBy: ['a', 'b', 'c', 'd', 'e'] })],
      total: 10000,
    });
    const r = splitBill(bill);
    expect(byUser(r)).toEqual({ a: 2000, b: 2000, c: 2000, d: 2000, e: 2000 });
    expect(r.unclaimedItemIdx).toEqual([]);
  });

  it('charges only the two who drank the cola', () => {
    const colas = Array.from({ length: 10 }, (_, i) =>
      item(i + 1, `Cola Zero ${i + 1}`, 500, { claimedBy: ['a', 'b'] }),
    );
    const r = splitBill(baseBill({ participants: people, items: colas, total: 5000 }));
    expect(byUser(r)).toEqual({ a: 2500, b: 2500, c: 0, d: 0, e: 0 });
  });

  it('splits the colas nobody took between everyone, on top of what I took', () => {
    // 10 × 500: I took 6, the other 4 are unclaimed and go to all five people (400 each).
    const colas = Array.from({ length: 10 }, (_, i) =>
      item(i + 1, `Cola Zero ${i + 1}`, 500, { claimedBy: i < 6 ? ['a'] : [] }),
    );
    const r = splitBill(baseBill({ participants: people, items: colas, total: 5000 }));
    expect(byUser(r)).toEqual({ a: 3000 + 400, b: 400, c: 400, d: 400, e: 400 });
    expect(r.unclaimedItemIdx).toEqual([7, 8, 9, 10]);
  });

  it('counts a user once even if an old bill stored them twice', () => {
    const bill = baseBill({ items: [item(1, 'Cola', 1500, { claimedBy: ['beke', 'beke', 'aidar'] })], total: 1500 });
    expect(byUser(splitBill(bill))).toEqual({ beke: 750, aidar: 750, daniyar: 0 });
  });
});

describe('tax', () => {
  it('splits a tax added on top proportionally, with no unexplained gap', () => {
    const bill = baseBill({
      items: [item(1, 'Lomo', 300000, { claimedBy: ['beke'] }), item(2, 'Ceviche', 100000, { claimedBy: ['aidar'] })],
      participants: [
        { userId: 'beke', displayName: 'Беке' },
        { userId: 'aidar', displayName: 'Айдар' },
      ],
      taxAbs: 32000, // 8% INC
      serviceFeeAbs: 40000, // 10% propina
      total: 472000,
    });
    const r = splitBill(bill);
    expect(r.tax).toBe(32000);
    expect(r.gap).toBe(0);
    expect(byUser(r)).toEqual({ beke: 354000, aidar: 118000 });
    expect(reconcile(bill, r)).toBe(0);
  });
});
