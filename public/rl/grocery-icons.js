/* A picture for each grocery row. An item with a photo in grocery-photos.js gets that photo. Otherwise the picture is
 * drawn here as a plain shape (no third-party artwork): from the item's name first (a tomato gets a tomato), then from
 * its PriceCatcher group, and a plain box is the last resort, so every row gets a picture.
 * Built with DOM calls, not innerHTML, so it works under the strict CSP. */

import { GROCERY_PHOTOS } from "./grocery-photos.js";

const NS = "http://www.w3.org/2000/svg";

// Each kind: a list of shapes on a 24 x 24 grid. [tag, attributes]
const SHAPES = {
  tomato: [["path", { d: "M12 9.5c-4.2 0-7 2.5-7 5.9 0 3.4 2.8 5.6 7 5.6s7-2.2 7-5.6c0-3.4-2.8-5.9-7-5.9z" }],
    ["path", { d: "M9.2 9.2l2.8 1.4 2.8-1.4" }], ["path", { d: "M12 10.6V6.2" }]],
  chili: [["path", { d: "M15.5 4.2c.9 3.6-.2 7.7-3.2 10.5-2 1.9-4.1 3-6.8 3.3 2.4-3.6 3.5-7.4 4-10.9.4-2.6 2.3-4.2 6-2.9z" }],
    ["path", { d: "M15.5 4.2c.6-1 1.5-1.6 2.7-1.7" }]],
  onion: [["path", { d: "M12 9.2c-3.6 0-5.8 2.9-5.8 6.2 0 3.2 2.5 5.6 5.8 5.6s5.8-2.4 5.8-5.6c0-3.3-2.2-6.2-5.8-6.2z" }],
    ["path", { d: "M12 9.2c-.2-2 .2-3.8 1.4-5.2" }], ["path", { d: "M9.2 11.8c1.6.8 4 .8 5.6 0" }]],
  root: [["path", { d: "M8.5 8.5h7l-1.8 12.1a1 1 0 0 1-1 .9h-1.4a1 1 0 0 1-1-.9z" }],
    ["path", { d: "M12 8.5V4.5" }], ["path", { d: "M10.4 8.5L9 5.2" }], ["path", { d: "M13.6 8.5L15 5.2" }]],
  coconut: [["circle", { cx: 12, cy: 13, r: 7.5 }], ["circle", { cx: 10, cy: 11.8, r: 0.7 }],
    ["circle", { cx: 14, cy: 11.8, r: 0.7 }], ["circle", { cx: 12, cy: 15.5, r: 0.7 }]],
  chicken: [["ellipse", { cx: 9.5, cy: 14.5, rx: 5.2, ry: 3.6, transform: "rotate(-45 9.5 14.5)" }],
    ["path", { d: "M12.4 11.6l5.8-5.8" }], ["circle", { cx: 18.5, cy: 5.5, r: 1.4 }], ["circle", { cx: 20, cy: 4, r: 1.4 }]],
  veg: [["path", { d: "M5 19c0-7 5-13 14-14 0 9-6 14-14 14z" }], ["path", { d: "M5 19l8-8" }]],
  fruit: [["path", { d: "M12 8c-3-2-7 0-7 4.5C5 17 8 21 10 21c1.2 0 1.4-.8 2-.8s.8.8 2 .8c2 0 5-4 5-8.5C19 8 15 6 12 8z" }],
    ["path", { d: "M12 8V5" }], ["path", { d: "M12 5c1-2 3-2 4-1" }]],
  meat: [["path", { d: "M5 14c0-4 3-7 7-7s7 3 7 7-3 6-7 6-7-2-7-6z" }], ["circle", { cx: 18, cy: 6, r: 2.2 }], ["path", { d: "M16.4 7.6L14.5 9.5" }]],
  egg: [["path", { d: "M12 3c3.3 0 6 5.2 6 10.2A6 6 0 0 1 6 13.2C6 8.2 8.7 3 12 3z" }]],
  fish: [["ellipse", { cx: 10, cy: 12, rx: 7, ry: 4.5 }], ["path", { d: "M17 12l4-4v8z" }], ["circle", { cx: 7.5, cy: 11, r: 0.9 }]],
  grain: [["path", { d: "M4 12h16a8 8 0 0 1-16 0z" }], ["path", { d: "M8 8c0-2 2-3 4-3s4 1 4 3" }]],
  oil: [["path", { d: "M10 2h4v3l2 2v13a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V7l2-2z" }], ["path", { d: "M9 12h6" }]],
  jar: [["rect", { x: 5, y: 8, width: 14, height: 13, rx: 2 }], ["rect", { x: 6, y: 4, width: 12, height: 4, rx: 1 }]],
  carton: [["path", { d: "M7 8l5-4 5 4v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1z" }], ["path", { d: "M7 12h10" }]],
  cup: [["rect", { x: 5, y: 4, width: 14, height: 2.5, rx: 1 }], ["path", { d: "M6.5 7h11l-1.5 13h-8z" }]],
  bottle: [["rect", { x: 7, y: 9, width: 10, height: 12, rx: 2 }], ["path", { d: "M9 9V6h6v3" }], ["path", { d: "M12 6V3" }]],
  box: [["path", { d: "M4 8l8-4 8 4v8l-8 4-8-4z" }], ["path", { d: "M4 8l8 4 8-4" }], ["path", { d: "M12 12v8" }]],
};

// The item's name decides first, so "TOMATO" gets a tomato and "TELUR AYAM" an egg. Names are upper case; the first match wins.
// Order matters: a sardine is a fish though its name says SOS TOMATO, and a bar of soap is not a spice though it says SERBUK.
const NAME_RULES = [
  [/^SARDIN/, "fish"],
  [/BERUS|UBAT GIGI|SYAMPU|DEODORAN|SABUN|PELEMBUT|PENCUCI|PELUNTUR/, "bottle"],
  [/TELUR/, "egg"],
  [/SANTAN|SUSU|KRIMER|LACTOGEN|DUMEX|ENFAGROW|DUTCH LADY|ANMUM|YOGURT|LACTEL|COFFEE-MATE/, "carton"],
  [/BERAS|BIHUN|MEE|MI SEGERA|TEPUNG|GANDUM|ESEN|CERELAC|BISKUT|RUSK|ROTI|MILNA/, "grain"],
  [/SOS|KICAP|PERENCAH|SERBUK|KARI|GARAM|SAPUAN|JEM |LIVITA|MAYONIS|KIUB/, "jar"],
  [/SOTONG|UDANG|IKAN|KETAM/, "fish"],
  [/TOMATO/, "tomato"],
  [/CILI|LADA BENGGALA/, "chili"],
  [/BAWANG/, "onion"],
  [/HALIA|LOBAK|UBI|KUNYIT/, "root"],
  [/SAWI|BAYAM|KANGKUNG|KAILAN|KUBIS|BROKOLI|KACANG PANJANG|KACANG BUNCIS|KACANG BENDI|TIMUN|TERUNG|LENGKUAS/, "veg"],
  [/KELAPA/, "coconut"],
  [/AYAM|DADA|PAHA|THIGH|WHOLE LEG|KEPAK/, "chicken"],
  [/DAGING/, "meat"],
  [/MINYAK|MARJERIN|MENTEGA/, "oil"],
  [/NESCAFE|COCA|PEPSI|F&N|MIRINDA|100 PLUS|SEVEN UP|RED BULL|JUS /, "cup"],
  [/ANGGUR|OREN|LIMAU|STRAWBERI|BUAH/, "fruit"],
];

// Otherwise the PriceCatcher group decides (the group names are as the collector writes them).
const GROUP_KIND = {
  "SAYUR-SAYURAN": "veg", "BAWANG": "veg", "CILI KERING": "veg", "UBI KENTANG": "veg",
  "BUAH-BUAHAN": "fruit",
  "AYAM": "meat", "DAGING": "meat",
  "TELUR": "egg",
  "BAHAN LAUT": "fish", "IKAN DARAT": "fish", "IKAN DALAM TIN": "fish", "HASIL LAUT KERING": "fish",
  "BERAS": "grain", "TEPUNG": "grain", "BIHUN": "grain", "MI SEGERA": "grain", "MEE/KUETIAU": "grain", "ESEN DAN RAGI": "grain",
  "MINYAK DAN LEMAK": "oil", "MENTEGA": "oil",
  "GULA": "jar", "SANTAN (KOTAK)": "carton", "KELAPA": "jar", "KACANG": "jar", "REMPAH RATUS (BERBUNGKUS)": "jar",
  "REMPAH RATUS (TIDAK BERBUNGKUS)": "jar", "KICAP DAN SOS": "jar", "SAPUAN (SPREADS)": "jar",
  "SUSU BAYI": "carton", "MAKANAN BAYI": "carton", "KRIMER DAN SUSU TEPUNG": "carton",
  "TERSEDIA MINUM": "cup", "BAHAN-BAHAN MINUMAN": "cup",
  "PENJAGAAN DIRI": "bottle", "PENJAGAAN RUMAH": "bottle",
};

/* The kind for an item: from its name, else from its group, else "box" (so a new item still gets a picture). */
export function groceryKind(group, name) {
  const n = String(name || "").toUpperCase();
  const hit = NAME_RULES.find(([re]) => re.test(n));
  if (hit) return hit[1];
  return GROUP_KIND[String(group || "").trim().toUpperCase()] || "box";
}

/* The picture: the item's photo when it has one, else a drawn one. Either way it is decorative: the name sits beside it. */
export function groceryPicture(group, name) {
  const key = String(name || "");
  if (Object.hasOwn(GROCERY_PHOTOS, key)) {
    const img = document.createElement("img");
    img.className = "rl-gro__pic rl-gro__pic--photo";
    img.src = new URL("grocery-photos/" + GROCERY_PHOTOS[key], import.meta.url).href;
    img.alt = "";
    img.width = 40;
    img.height = 40;
    img.loading = "lazy";
    img.decoding = "async";
    // Offline, or a photo that did not load: the drawn picture takes its place.
    img.addEventListener("error", () => img.replaceWith(drawnPicture(groceryKind(group, name))), { once: true });
    return img;
  }
  return drawnPicture(groceryKind(group, name));
}

/* A plain drawn picture (an inline SVG) of one kind. */
function drawnPicture(kind) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "rl-gro__pic rl-gro__pic--" + kind);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const [tag, attrs] of SHAPES[kind]) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}
