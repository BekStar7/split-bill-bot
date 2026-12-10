import { describe, expect, it } from 'vitest';
import { claimersOf, tapClaim } from '../src/core/claims.js';
import type { BillItem } from '../src/core/types.js';

const item = (claimedBy: string[] = []): BillItem => ({
  idx: 1,
  title: 'Кальян',
  qty: 1,
  unitPrice: 8000,
  amount: 8000,
  shared: false,
  claimedBy,
});

describe('tapClaim', () => {
  it('toggles the tapper in and out', () => {
    const it1 = item();
    expect(tapClaim(it1, 'bek')).toBe('added');
    expect(tapClaim(it1, 'ali')).toBe('added');
    expect(it1.claimedBy).toEqual(['bek', 'ali']);
    expect(tapClaim(it1, 'bek')).toBe('released');
    expect(it1.claimedBy).toEqual(['ali']);
  });

  it('has no cap on the number of people', () => {
    const hookah = item();
    for (const u of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) expect(tapClaim(hookah, u)).toBe('added');
    expect(hookah.claimedBy).toHaveLength(7);
  });
});

describe('claimersOf', () => {
  it('lists each person once, in first-claim order', () => {
    expect(claimersOf(item(['bek', 'ali', 'bek']))).toEqual(['bek', 'ali']);
  });
});
