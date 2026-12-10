/* A simple picture for each grocery row. These are drawn here, as plain shapes (no photographs, no third-party artwork),
 * so there is nothing to license and nothing to load. The kind comes from the item's PriceCatcher group, which every item
 * has, so every row gets a picture. Built with DOM calls, not innerHTML, so it works under the strict CSP. */

const NS = "http://www.w3.org/2000/svg";

// Each kind: a list of shapes on a 24 x 24 grid. [tag, attributes]
const SHAPES = {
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

// Which picture goes with which PriceCatcher group (the group names are as the collector writes them).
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

/* The kind for a group, or "box" for anything not listed (so a new group still gets a picture). */
export function groceryKind(group) {
  return GROUP_KIND[String(group || "").trim().toUpperCase()] || "box";
}

/* The picture as an inline SVG element. It is decorative: the item's name sits beside it. */
export function groceryPicture(group) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "rl-gro__pic rl-gro__pic--" + groceryKind(group));
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const [tag, attrs] of SHAPES[groceryKind(group)]) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
}
