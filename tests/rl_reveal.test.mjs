import { test } from "node:test";
import assert from "node:assert/strict";
import { startsHidden, reducedMotion, startReveal } from "../public/rl/reveal.js";

test("only an element clearly below the screen starts hidden", () => {
  assert.equal(startsHidden(100, 800), false);
  assert.equal(startsHidden(760, 800), false);
  assert.equal(startsHidden(900, 800), true);
  assert.equal(startsHidden(NaN, 800), false);
});

test("reduced motion is read from the page setting and from the system", () => {
  const doc = (motion) => ({ documentElement: { dataset: { motion } } });
  assert.equal(reducedMotion(doc("reduce"), { matchMedia: () => ({ matches: false }) }), true);
  assert.equal(reducedMotion(doc(undefined), { matchMedia: () => ({ matches: true }) }), true);
  assert.equal(reducedMotion(doc(undefined), { matchMedia: () => ({ matches: false }) }), false);
});

test("without IntersectionObserver the cards are simply shown", () => {
  assert.equal(startReveal({}, { doc: {}, win: {} }), null);
});
