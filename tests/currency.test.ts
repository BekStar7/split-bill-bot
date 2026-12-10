import { describe, expect, it } from 'vitest';
import { currencySymbol } from '../src/core/currency.js';

describe('currencySymbol', () => {
  it('maps unambiguous ISO codes to their symbol', () => {
    expect(currencySymbol('KZT', '₸')).toBe('₸');
    expect(currencySymbol('rub', '₸')).toBe('₽');
    expect(currencySymbol('USD', '₸')).toBe('$');
  });

  it('shows the ISO code for "$"-currencies other than USD', () => {
    expect(currencySymbol('COP', '₸')).toBe('COP');
    expect(currencySymbol('MXN', '₸')).toBe('MXN');
  });

  it('falls back to the default when OCR gave nothing usable', () => {
    expect(currencySymbol(null, '₸')).toBe('₸');
    expect(currencySymbol('', '₸')).toBe('₸');
    expect(currencySymbol('dollars', '₸')).toBe('₸');
  });
});
