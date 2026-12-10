// Money is stored as integer minor units (e.g. cents) plus an ISO 4217 code,
// so there is no floating-point drift and currencies are never mixed.

const COMMON = [
  'USD', 'EUR', 'GBP', 'INR', 'JPY', 'CNY', 'CAD', 'AUD', 'NZD', 'CHF', 'SEK', 'NOK', 'DKK',
  'SGD', 'HKD', 'AED', 'SAR', 'QAR', 'ZAR', 'BRL', 'MXN', 'KRW', 'THB', 'MYR', 'IDR', 'PHP',
  'PKR', 'BDT', 'LKR', 'NPR', 'NGN', 'KES', 'EGP', 'TRY', 'PLN', 'CZK', 'HUF', 'ILS', 'VND',
  'TWD', 'ARS', 'CLP', 'COP', 'PEN',
];

export function isValidCurrency(code) {
  if (typeof code !== 'string' || !/^[A-Z]{3}$/.test(code)) return false;
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: code });
    return true;
  } catch {
    return false;
  }
}

export function currencyDigits(code) {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}

let names;
export function currencyName(code) {
  try {
    names ??= new Intl.DisplayNames(undefined, { type: 'currency' });
    return names.of(code) || code;
  } catch {
    return code;
  }
}

/** Options for a currency <select>: common codes plus any extras in use. */
export function currencyOptions(extra = []) {
  const codes = [...new Set([...extra.filter(Boolean), ...COMMON])];
  return codes
    .sort((a, b) => a.localeCompare(b))
    .map((c) => ({ value: c, label: `${c} — ${currencyName(c)}` }));
}

/**
 * Parse user input into minor units. Accepts "12", "12.5", "12,50", "1,234.56".
 * Returns { ok: true, minor } or { ok: false, error }.
 */
export function parseAmount(raw, currency) {
  let s = String(raw ?? '').trim().replace(/\s/g, '');
  if (!s) return { ok: false, error: 'Enter an amount.' };
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, error: 'Use numbers only, for example 12.50.' };
  const digits = currencyDigits(currency);
  const [int, frac = ''] = s.split('.');
  if (frac.length > digits) {
    return {
      ok: false,
      error: digits === 0 ? `${currency} amounts can't have decimals.` : `Use at most ${digits} decimal places.`,
    };
  }
  const scale = 10 ** digits;
  const minor = Number(int) * scale + (digits ? Number(frac.padEnd(digits, '0')) : 0);
  if (minor <= 0) return { ok: false, error: 'Amount must be greater than zero.' };
  if (!Number.isSafeInteger(minor) || minor > 1e10 * scale) return { ok: false, error: 'That amount is too large.' };
  return { ok: true, minor };
}

export function minorToInput(minor, currency) {
  const d = currencyDigits(currency);
  return (minor / 10 ** d).toFixed(d);
}

const nf = new Map();
export function formatMoney(minor, currency) {
  if (!nf.has(currency)) {
    try {
      nf.set(currency, new Intl.NumberFormat(undefined, { style: 'currency', currency }));
    } catch {
      nf.set(currency, { format: (v) => `${v.toFixed(2)} ${currency}` });
    }
  }
  return nf.get(currency).format(minor / 10 ** currencyDigits(currency));
}

/** Sort currency codes with the preferred one first, then alphabetically. */
export function sortCurrencies(codes, preferred) {
  return [...codes].sort((a, b) => (a === preferred ? -1 : b === preferred ? 1 : a.localeCompare(b)));
}
