// Laptop navigation (public/rl/nav.js): the pure rule for hiding the header, and that the markup and CSS it depends on are in place.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { headerHidden, HIDE_AFTER, MIN_SCROLL } from "../public/rl/nav.js";

const read = (p) => fs.readFileSync(new URL("../public/" + p, import.meta.url), "utf8");

test("the header stays while the page is near the top", () => {
  assert.equal(headerHidden({ y: 0, lastY: 0 }), false);
  assert.equal(headerHidden({ y: HIDE_AFTER, lastY: 40 }), false);
  assert.equal(headerHidden({ wasHidden: true, y: HIDE_AFTER - 1, lastY: HIDE_AFTER + 200 }), false);
});

test("scrolling down past the top hides the header, scrolling up shows it", () => {
  assert.equal(headerHidden({ y: 500, lastY: 400 }), true);
  assert.equal(headerHidden({ wasHidden: true, y: 380, lastY: 500 }), false);
});

test("small moves keep the current state (no flicker on jitter)", () => {
  assert.equal(headerHidden({ wasHidden: true, y: 500 + MIN_SCROLL - 1, lastY: 500 }), true);
  assert.equal(headerHidden({ wasHidden: false, y: 500 - MIN_SCROLL + 1, lastY: 500 }), false);
});

test("an open menu, focus in the bar, or the pointer at the top keeps the header in view", () => {
  assert.equal(headerHidden({ wasHidden: true, y: 800, lastY: 400, keepOpen: true }), false);
  assert.equal(headerHidden({ wasHidden: true, y: 800, lastY: 400, pointerNearTop: true }), false);
});

test("nav.js is in the service worker's shell and the markup has the Menu button wired to the panel", () => {
  const sw = read("sw.js");
  assert.match(sw, /"\/rl\/nav\.js"/, "nav.js is precached");
  assert.match(sw, /const VERSION\s+= "rakyatlens-v124"/);
  const html = read("index.html");
  assert.match(html, /<button class="rl-glass rl-menu-toggle" type="button" id="rl-menu-btn" aria-controls="rl-tabbar" aria-expanded="false"/);
  assert.match(html, /<nav class="rl-tabbar rl-glass" id="rl-tabbar"/);
  assert.match(read("rl/app.js"), /import \{ initNav \} from "\.\/nav\.js";/);
});

test("the laptop rules are inside the 42rem breakpoint, so phones keep their layout", () => {
  const css = read("rl/app.css");
  const block = css.slice(css.indexOf(".rl-menu-toggle { display: none; }"));
  assert.match(block, /@media \(min-width: 42rem\) \{\s*\.rl-header \{ transition/);
  assert.match(read("rl/components.css"), /@media \(min-width: 42rem\) \{\s*\.rl-tabbar \{ display: none;/);
});

test("Menu has a label in both languages", () => {
  assert.match(read("rl/i18n/en.js"), /menu: "Menu"/);
  assert.match(read("rl/app.css"), /\.rl-menu-toggle \{[^}]*background: var\(--rl-primary\)/, "a solid, high-contrast button");
  assert.match(read("rl/i18n/ms.js"), /menu: "Menu"/);
});
