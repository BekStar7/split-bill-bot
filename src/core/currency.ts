/**
 * Receipts come from wherever the table happens to be eating, so the currency is read
 * off the receipt (ISO 4217 code from OCR) rather than fixed per bot.
 *
 * Only symbols that are unambiguous on their own are mapped. "$" is shared by USD, COP,
 * MXN, ARS, CLP…, so everything except USD shows its ISO code instead.
 */
const SYMBOLS: Record<string, string> = {
  KZT: '₸',
  RUB: '₽',
  USD: '$',
  EUR: '€',
  GBP: '£',
  TRY: '₺',
  GEL: '₾',
  AMD: '֏',
  UAH: '₴',
  ILS: '₪',
  INR: '₹',
  THB: '฿',
  KRW: '₩',
  VND: '₫',
  UZS: 'сум',
  KGS: 'сом',
};

/** "kzt" → "₸", "COP" → "COP", garbage/empty → fallback (the bot's default currency). */
export function currencySymbol(code: string | null | undefined, fallback: string): string {
  const iso = code?.trim().toUpperCase() ?? '';
  if (!/^[A-Z]{3}$/.test(iso)) return fallback;
  return SYMBOLS[iso] ?? iso;
}
