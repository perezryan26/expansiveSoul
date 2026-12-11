const formatters = new Map<string, Intl.NumberFormat>();

/** Format integer cents. Whole amounts drop the ".00". */
export function formatMoney(cents: number, currency = 'usd') {
  const whole = cents % 100 === 0;
  const key = `${currency}:${whole}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
      minimumFractionDigits: whole ? 0 : 2,
    });
    formatters.set(key, f);
  }
  return f.format(cents / 100);
}
