/* The calculators, as plain functions: numbers in, numbers out. No DOM, no network, no clock.
 * Every result is an ESTIMATE worked out from numbers the person typed and a published figure, and the screen says so.
 * Money is rounded to the sen only at the end, so rounding never builds up. */

const finite = (n) => typeof n === "number" && Number.isFinite(n);
const sen = (n) => Math.round(n * 100) / 100;
const pct1 = (n) => Math.round(n * 10) / 10;

/* Reads what a person typed: digits with an optional decimal point and optional thousands commas ("1,250.50", "RM 3.77").
 * Returns null for anything else, for empty input and for values outside [min, max]. Never guesses. */
export function parseAmount(text, { min = 0, max = 1e9, minExclusive = true } = {}) {
  const s = String(text == null ? "" : text).trim().replace(/^RM\s*/i, "").replace(/(\d),(?=\d{3}(\D|$))/g, "$1");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  if (!finite(n) || n > max || (minExclusive ? n <= min : n < min)) return null;
  return n;
}

/* Cost of filling up: litres x price per litre. */
export function fuelFill(litres, price) {
  if (!finite(litres) || !finite(price)) return null;
  return { litres, price, total: sen(litres * price) };
}

/* Cost of a trip: distance and the car's use in litres per 100 km give the litres; litres x price give the cost. */
export function fuelTrip(km, litresPer100, price) {
  if (!finite(km) || !finite(litresPer100) || !finite(price)) return null;
  const litres = (km * litresPer100) / 100;
  return { km, litresPer100, price, litres: Math.round(litres * 100) / 100, total: sen(litres * price) };
}

/* What the same litres cost at two published prices, and the difference (always >= 0, in the direction of the cheaper). */
export function priceGap(litres, a, b) {
  if (![litres, a, b].every(finite)) return null;
  const ca = sen(litres * a), cb = sen(litres * b);
  return { a: ca, b: cb, diff: sen(Math.abs(ca - cb)) };
}

/* Is my pay keeping up with prices?
 *   payThen, payNow : what the person earned then and earns now (typed)
 *   cpiThen, cpiNow : the published headline CPI index for the two months
 * Real change = (1 + pay change) / (1 + price change) - 1. "Needed" is the pay that would buy what payThen bought. */
export function payVsPrices({ payThen, payNow, cpiThen, cpiNow }) {
  if (![payThen, payNow, cpiThen, cpiNow].every(finite) || payThen <= 0 || payNow <= 0 || cpiThen <= 0 || cpiNow <= 0) return null;
  const payPct = (payNow / payThen - 1) * 100, pricePct = (cpiNow / cpiThen - 1) * 100;
  const realPct = ((payNow / payThen) / (cpiNow / cpiThen) - 1) * 100;
  const needed = sen(payThen * (cpiNow / cpiThen));
  const gap = sen(payNow - needed);
  const verdict = Math.abs(realPct) < 0.5 ? "even" : realPct > 0 ? "ahead" : "behind";
  return { payPct: pct1(payPct), pricePct: pct1(pricePct), realPct: pct1(realPct), needed, gap, verdict };
}

/* "RM x then buys about RM y now": the amount that has the same buying power at today's prices. */
export function sameBuyingPower(amount, cpiThen, cpiNow) {
  if (![amount, cpiThen, cpiNow].every(finite) || cpiThen <= 0) return null;
  return sen(amount * (cpiNow / cpiThen));
}
