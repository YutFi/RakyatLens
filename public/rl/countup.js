/* Count-up for the big figures in cards. When a card with a figure appears, its number counts up once from zero to its
 * value over about 0.7 seconds, then the exact text the card was built with is put back (so the final text is never
 * rounded or reformatted by this file). Only the number moves: the sign, "RM", "%" and any words stay as they were.
 * Skipped for anyone who asks for reduced motion (system setting or the app's Settings), and for anything that is not
 * a single plain number (dates, times, ranges). Nothing here changes a figure's value or its source. */
import { getLang } from "./i18n.js";

const DONE = new WeakSet();
const DURATION = 700;

const reduced = () =>
  document.documentElement.dataset.motion === "reduce" ||
  (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

const loc = (lang) => (lang === "ms" ? "ms-MY" : "en-MY");

/* The decimal and group separators this language's formatter uses (read from the formatter, not guessed). */
function separators(lang) {
  const parts = new Intl.NumberFormat(loc(lang)).formatToParts(1234.5);
  const pick = (type, fallback) => (parts.find((p) => p.type === type) || { value: fallback }).value;
  return { dec: pick("decimal", "."), group: pick("group", ",") };
}

/* Splits "RM 3.77 per litre" style text into { pre, num, post, digits } when it holds exactly one number. */
export function splitFigure(text, lang) {
  if (/[/:–—]|to\b|hingga\b/.test(text)) return null;   // dates, times and ranges are not counted
  const runs = text.match(/\d[\d.,]*\d|\d/g) || [];
  if (runs.length !== 1) return null;
  const { dec, group } = separators(lang);
  const num = runs[0];
  const start = text.indexOf(num), pre = text.slice(0, start), post = text.slice(start + num.length);
  const normal = num.split(group).join("").replace(dec, ".");
  const value = Number(normal);
  if (!Number.isFinite(value)) return null;
  const digits = normal.includes(".") ? normal.split(".")[1].length : 0;
  return { pre, post, value, digits, useGrouping: num.includes(group) };
}

function format(n, digits, useGrouping, lang) {
  return new Intl.NumberFormat(loc(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping }).format(n);
}

/* Counts one element up, once. Elements with child nodes (labels, icons) are left alone. */
export function countUp(el, now = () => performance.now()) {
  if (DONE.has(el) || el.children.length) return;
  DONE.add(el);
  const original = el.textContent;
  const lang = getLang();
  const fig = splitFigure(original, lang);
  if (!fig || reduced()) return;
  const start = now();
  const step = (time) => {
    const p = Math.min(1, (time - start) / DURATION);
    const eased = 1 - Math.pow(1 - p, 3);   // ease out: fast at first, settles on the value
    if (p < 1) {
      el.textContent = fig.pre + format(fig.value * eased, fig.digits, fig.useGrouping, lang) + fig.post;
      requestAnimationFrame(step);
    } else {
      el.textContent = original;             // the exact text the card was built with
    }
  };
  requestAnimationFrame(step);
}

/* Watches the page: every figure that is added (a card that loads, a pop-up that opens) counts up once. */
export function startCountUp(root = document.body) {
  if (typeof MutationObserver === "undefined" || !root) return null;
  const scan = (node) => {
    if (node.nodeType !== 1) return;
    if (node.matches && node.matches(".rl-stat__value")) countUp(node);
    if (node.querySelectorAll) node.querySelectorAll(".rl-stat__value").forEach((el) => countUp(el));
  };
  const obs = new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) scan(n);
  });
  obs.observe(root, { childList: true, subtree: true });
  scan(root);
  return obs;
}
