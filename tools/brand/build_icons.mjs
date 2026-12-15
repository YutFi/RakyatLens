#!/usr/bin/env node
// Render the PNG app icons and the social card from the SVG sources in public/brand/.
// Needs Playwright with Chromium (preinstalled in the cloud sandbox). The social card text uses Inter if installed.
// Usage: node tools/brand/build_icons.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const dir = join(dirname(fileURLToPath(import.meta.url)), "../../public/brand");
const svg = (n) => readFileSync(join(dir, n), "utf8");
const png = (n, size) => ({ file: n, w: size, h: size });

const jobs = [
  { file: "icon-192.png", size: 192, svg: "logo-mark.svg" },            // manifest "any"
  { file: "icon-512.png", size: 512, svg: "logo-mark.svg" },            // manifest "any"
  { file: "icon-maskable-512.png", size: 512, svg: "icon-maskable.svg" }, // manifest "maskable" (80% safe zone)
  { file: "apple-touch-icon.png", size: 180, svg: "icon-maskable.svg" },  // iOS rounds the corners itself: full-bleed
  { file: "favicon-32.png", size: 32, svg: "favicon.svg" },
];

const browser = await chromium.launch();
for (const j of jobs) {
  const page = await browser.newPage({ viewport: { width: j.size, height: j.size }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0">${svg(j.svg).replace("<svg ", `<svg width="${j.size}" height="${j.size}" `)}</body>`);
  await page.screenshot({ path: join(dir, j.file), omitBackground: true });
  await page.close();
}

// Social card 1200x630 (Open Graph / link previews).
const mark = svg("logo-mark.svg").replace("<svg ", '<svg width="200" height="200" ');
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<body style="margin:0;width:1200px;height:630px;background:linear-gradient(155deg,#ffffff 0%,#f6f5f2 60%,#e6e3dd 100%);color:#14161c;font-family:Inter,system-ui,sans-serif;position:relative;overflow:hidden">
  <div style="position:absolute;right:-200px;top:-260px;width:820px;height:820px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,1),transparent)"></div>
  <div style="position:absolute;right:-260px;bottom:-380px;width:900px;height:900px;border-radius:50%;background:radial-gradient(closest-side,rgba(59,102,240,.16),transparent)"></div>
  <div style="position:absolute;left:96px;top:120px;filter:drop-shadow(0 14px 28px rgba(0,0,0,.18))">${mark}</div>
  <div style="position:absolute;left:96px;top:370px;font-size:96px;font-weight:700;letter-spacing:-2px">Rakyat<span style="color:#1f4fe0;font-weight:700">Lens</span></div>
  <div style="position:absolute;left:100px;top:490px;font-size:44px;font-weight:500;color:#2a2b31">Made in Malaysia, Only for Malaysian.</div>
  <div style="position:absolute;left:100px;top:566px;font-size:24px;color:#5c606b">Independent. Not a government service.</div></body>`);
await page.screenshot({ path: join(dir, "og-image.png") });
await browser.close();
console.log("icons written to", dir);
