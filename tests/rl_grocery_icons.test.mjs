// Grocery pictures: an item gets its picture from its name, else from its PriceCatcher group, else a plain box.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { groceryKind } from "../public/rl/grocery-icons.js";
import { GROCERY_PHOTOS } from "../public/rl/grocery-photos.js";
import { deriveGroceries } from "../public/rl/derive-living.js";

const prices = JSON.parse(readFileSync(new URL("../public/prices.json", import.meta.url), "utf8"));
const KINDS = new Set(["tomato", "chili", "onion", "root", "veg", "fruit", "meat", "chicken", "egg", "fish", "grain", "oil",
  "jar", "carton", "cup", "bottle", "coconut", "box"]);

test("grocery picture: the item's name picks the picture", () => {
  assert.equal(groceryKind("SAYUR-SAYURAN", "TOMATO"), "tomato");
  assert.equal(groceryKind("", "Tomato (1kg)"), "tomato");
  assert.equal(groceryKind("", "CILI HIJAU"), "chili");
  assert.equal(groceryKind("", "TELUR AYAM GRED A"), "egg");
  assert.equal(groceryKind("", "PAHA AYAM (CHICKEN DRUMSTICK)"), "chicken");
  assert.equal(groceryKind("", "SARDIN CAP AYAM (SOS TOMATO)"), "fish");       // a sardine, not a tomato or a sauce
  assert.equal(groceryKind("", "SERBUK KARI IKAN ADABI"), "jar");              // a spice, not a fish
  assert.equal(groceryKind("", "MAGGI MI SEGERA PERISA KARI"), "grain");       // noodles, not a spice
  assert.equal(groceryKind("", "SABUN SERBUK ATTACK (AROMA FRESH + COLOUR)"), "bottle");
  assert.equal(groceryKind("", "SANTAN KELAPA JENAMA AYAM BRAND"), "carton"); // coconut milk, not a coconut or a chicken
});

test("grocery picture: with no name match the group picks it, and an unknown group gets a box", () => {
  assert.equal(groceryKind("BERAS", ""), "grain");
  assert.equal(groceryKind("AYAM", ""), "meat");
  assert.equal(groceryKind("SOMETHING NEW", "SOMETHING NEW"), "box");
  assert.equal(groceryKind(undefined, undefined), "box");
});

test("grocery picture: every item in the data gets a known picture", () => {
  const items = deriveGroceries(prices).items;
  for (const it of items) assert.ok(KINDS.has(groceryKind(it.k, it.n)), it.n);
});

test("groceries: the item keeps its PriceCatcher group, so the group can pick a picture", () => {
  const tomato = deriveGroceries(prices).items.find((x) => x.n === "TOMATO");
  assert.equal(tomato.k, "SAYUR-SAYURAN");
});

test("grocery photos: every photo file exists, and every key is an item name in prices.json", () => {
  const keys = Object.keys(GROCERY_PHOTOS);
  assert.ok(keys.length > 150, "most items have a photo");
  for (const key of keys) {
    assert.ok(JSON.stringify(prices).includes(JSON.stringify(key)), key);
    assert.ok(existsSync(new URL("../public/rl/grocery-photos/" + GROCERY_PHOTOS[key], import.meta.url)), GROCERY_PHOTOS[key]);
  }
});
