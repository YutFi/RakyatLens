#!/usr/bin/env node
// WCAG contrast check for public/rl/tokens.css. No dependencies. Exit code 1 if any pair fails.
// Usage: node tools/brand/check_contrast.mjs
// Text pairs need 4.5:1 (normal text). Non-text pairs (focus ring, input edge) need 3:1.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../public/rl/tokens.css"), "utf8");

function block(startRe) {            // text of the first top-level { ... } after the match
  const i = css.search(startRe);
  const open = css.indexOf("{", i);
  let depth = 0, j = open;
  for (; j < css.length; j++) { if (css[j] === "{") depth++; if (css[j] === "}" && --depth === 0) break; }
  return css.slice(open + 1, j);
}
function vars(text) {
  const m = {};
  for (const [, k, v] of text.matchAll(/(--rl-[\w-]+):\s*([^;]+);/g)) m[k] = v.trim();
  return m;
}
const base = vars(block(/^:root \{/m));
const themes = {
  light: base,
  dark: { ...base, ...vars(block(/^:root\[data-theme="dark"\]/m)) },
};

function parse(c, v) {               // -> [r,g,b,a]
  c = c.trim();
  let m;
  if ((m = c.match(/^var\((--rl-[\w-]+)\)$/))) return parse(v[m[1]], v);
  if ((m = c.match(/^#([0-9a-f]{6})$/i))) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  if ((m = c.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)(?:\s*\/\s*([\d.]+))?\s*\)$/))) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  throw new Error("cannot parse " + c);
}
const over = (top, bot) => [0, 1, 2].map(i => top[i] * top[3] + bot[i] * (1 - top[3])).concat(1);
const lum = ([r, g, b]) => { const f = x => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

let fail = 0, n = 0;
for (const [name, v] of Object.entries(themes)) {
  const C = k => parse(v[k], v);
  // Worst-case colour behind glass: the page background with each glow tint on top (the greys and whites).
  const rgbaIn = (str) => [...str.matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/g)].map(m => [+m[1], +m[2], +m[3], +m[4]]);
  const glows = rgbaIn(v["--rl-glow"]);
  const behind = { bg: C("--rl-bg") };
  glows.forEach((g, i) => { behind["bg+glow" + (i + 1)] = over(g, C("--rl-bg")); });
  const glass = Object.fromEntries(Object.entries(behind).map(([k, b]) => ["glass over " + k, over(C("--rl-glass-bg"), b)]));
  const cardGloss = rgbaIn(v["--rl-gloss-card"])[0];
  // Cards are see-through: test the card colour over the page background and over every aurora tint.
  const cardBg = C("--rl-card-bg");
  const cards = Object.fromEntries(Object.entries(behind).map(([k, b]) => ["card over " + k, over(cardBg, b)]));
  const surfaces = { bg: C("--rl-bg"), ...cards, surface: C("--rl-surface"), "surface-2": C("--rl-surface-2"),
    "card gloss": over(cardGloss, C("--rl-surface")), ...glass };
  // Hero card: lightest corner of the gradient, plus the white gloss band, plus every sheen stacked on top.
  const heroGloss = over(rgbaIn(v["--rl-gloss-hero"])[0], C("--rl-hero-top"));
  const heroGlows = rgbaIn(v["--rl-hero-fill"]);
  // Each glow sits in a different corner, so test each one alone over the lightest base (a deliberate worst case).
  // Active tab: a tinted bubble on top of the glass.
  const bubble = Object.fromEntries(Object.entries(glass).map(([k, g]) => ["tab bubble on " + k, over(C("--rl-bubble"), g)]));
  Object.assign(surfaces, bubble);   // only text, text-2 and primary appear on the tab bar; see the pair list below
  const check = (label, fg, bg, min) => {
    n++; const r = ratio(fg, bg);
    if (r < min) { fail++; console.log(`FAIL [${name}] ${label}: ${r.toFixed(2)} < ${min}`); }
    else if (process.argv.includes("-v")) console.log(`ok   [${name}] ${label}: ${r.toFixed(2)}`);
  };
  for (const [sn, s] of Object.entries(surfaces))
    for (const t of ["--rl-text", "--rl-text-2", "--rl-text-3", "--rl-primary"]) {
      if (sn.startsWith("tab bubble") && t === "--rl-text-3") continue;   // hints never sit on the tab bar
      check(`${t} on ${sn}`, C(t), s, 4.5);
    }
  check("on-primary on primary", C("--rl-on-primary"), C("--rl-primary"), 4.5);
  check("on-primary on primary-hover", C("--rl-on-primary"), C("--rl-primary-hover"), 4.5);
  check("primary on surface-2 (active tab)", C("--rl-primary"), C("--rl-surface-2"), 4.5);
  check("on-primary on button top", C("--rl-on-primary"), C("--rl-btn-top"), 4.5);
  check("on-primary on button bottom", C("--rl-on-primary"), C("--rl-btn-bottom"), 4.5);
  check("hero text on hero bg", C("--rl-hero-text"), C("--rl-hero-bg"), 4.5);
  check("hero text on hero top + gloss", C("--rl-hero-text"), heroGloss, 4.5);
  heroGlows.forEach((g, i) => check("hero text on hero top + gloss + glow " + (i + 1), C("--rl-hero-text"), over(g, heroGloss), 4.5));
  check("hero accent on hero bg", C("--rl-hero-accent"), C("--rl-hero-bg"), 4.5);
  for (const s of ["live", "latest", "historical", "estimate", "warning"])
    check(`chip ${s}`, C(`--rl-${s}-fg`), C(`--rl-${s}-bg`), 4.5);
  for (const sn of ["bg", "surface"]) check(`chip unavailable on ${sn}`, C("--rl-unavailable-fg"), surfaces[sn], 4.5);
  for (const [sn, s] of Object.entries(surfaces)) check(`focus ring on ${sn}`, C("--rl-focus"), s, 3);
  check("focus ring on hero (uses hero accent colour)", C("--rl-hero-accent"), C("--rl-hero-bg"), 3);
  for (const sn of ["bg", "surface"]) check(`input edge on ${sn}`, C("--rl-border-strong"), surfaces[sn], 3);
}
console.log(fail ? `${fail} of ${n} pairs FAILED` : `All ${n} contrast pairs pass (light + dark).`);
process.exit(fail ? 1 : 0);
