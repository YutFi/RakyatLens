// The pop-up sheet module: the pure focus-trap rule, and that its source keeps the promises in its header.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { trapTarget } from "../public/rl/sheet.js";
import { DICTS } from "../public/rl/i18n.js";

const src = fs.readFileSync(new URL("../public/rl/sheet.js", import.meta.url), "utf8");
const css = fs.readFileSync(new URL("../public/rl/components.css", import.meta.url), "utf8");

test("trapTarget: Tab wraps from last to first, Shift+Tab from first to last, middle moves are left to the browser", () => {
  const [a, b, c] = ["a", "b", "c"];
  assert.equal(trapTarget([a, b, c], c, false), a);
  assert.equal(trapTarget([a, b, c], a, true), c);
  assert.equal(trapTarget([a, b, c], b, false), null);
  assert.equal(trapTarget([a, b, c], b, true), null);
});

test("trapTarget: focus on the sheet itself or outside it is pulled in; nothing focusable means the browser decides", () => {
  assert.equal(trapTarget(["a", "b"], "title", false), "a");
  assert.equal(trapTarget(["a", "b"], "title", true), "b");
  assert.equal(trapTarget([], "x", false), null);
  assert.equal(trapTarget(["only"], "only", false), "only");
  assert.equal(trapTarget(["only"], "only", true), "only");
});

test("sheet source: native modal dialog, named by its title, Escape and close button, focus return, history entry, scroll lock", () => {
  assert.match(src, /h\("dialog"/);
  assert.match(src, /showModal\(\)/);
  assert.match(src, /"aria-labelledby": titleId/);
  assert.match(src, /e\.key === "Escape"/);
  assert.match(src, /"aria-label": t\("sheet_close"\)/);
  assert.match(src, /opener\.isConnected/);
  assert.match(src, /history\.pushState\(\{ rlSheet/);
  assert.match(src, /addEventListener\("popstate"/);
  assert.match(src, /addEventListener\("hashchange"/);
  assert.match(src, /rl-scroll-lock/);
  assert.ok(!/innerHTML|insertAdjacentHTML|\.style\./.test(src), "no markup from strings, no inline styles (CSP)");
});

test("sheet css: scroll lock keeps the scrollbar gutter, the panel scrolls inside, reduced motion is covered by the duration tokens", () => {
  assert.match(css, /html\.rl-scroll-lock--gutter \{[^}]*scrollbar-gutter: stable/);
  assert.match(css, /\.rl-sheet__body \{[^}]*overflow-y: auto[^}]*overscroll-behavior: contain/);
  assert.match(css, /\.rl-sheet__panel \{[^}]*animation: rl-sheet-up var\(--rl-dur-slow\)/);
  assert.match(css, /\.rl-sheet__close \{[^}]*min-height: var\(--rl-touch\)/);
});

test("sheet strings exist in both languages", () => {
  assert.equal(DICTS.en.sheet_close, "Close");
  assert.equal(DICTS.ms.sheet_close, "Tutup");
});
