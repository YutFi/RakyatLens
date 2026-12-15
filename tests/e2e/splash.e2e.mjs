// Splash screen in a real browser: shows on a cold start, ends by about 2.2 s, hides for reduced motion and with no
// JavaScript, speaks the page's language, and never returns on a change of screen. Run with NODE_PATH=$(npm root -g).
// Set SPLASH_FRAMES_DIR to save one screenshot per animation frame (phone, light theme).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// CommonJS resolution, so NODE_PATH (the global playwright install) is honoured.
const { chromium } = createRequire(import.meta.url)("playwright");

const PUB = fileURLToPath(new URL("../../public/", import.meta.url));
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  let file = path.join(PUB, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
  if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;

const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  " + detail : ""}`); };
const style = (page, sel, prop) => page.$eval(sel, (el, p) => getComputedStyle(el)[p], prop);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
try {
  /* 1. Cold start: visible at once, gone by about 2.2 s */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "en-MY" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base, { waitUntil: "domcontentloaded" });
    check("cold start sets data-splash on the page", (await page.getAttribute("html", "data-splash")) === "on");
    check("splash is visible at the start", (await style(page, ".rl-splash", "visibility")) === "visible");
    await sleep(2500);
    check("splash is hidden after about 2.5 s", (await style(page, ".rl-splash", "visibility")) === "hidden");
    check("the app is there after the splash", await page.isVisible(".rl-header"));
    await page.waitForLoadState("load");
    check("no uncaught page errors", errors.length === 0, errors.join(" | "));

    /* A change of screen inside the app does not bring the splash back */
    await page.evaluate(() => { location.hash = "#/discover"; });
    await sleep(400);
    check("a change of screen does not show the splash again", (await style(page, ".rl-splash", "visibility")) === "hidden");
    check("the page changed screen", (await page.getAttribute("body", "data-route")) === "discover");
    await ctx.close();
  }

  /* 2. Animation frames (screenshots) with the clock stepped by hand */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "en-MY" });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".rl-splash");
    const dir = process.env.SPLASH_FRAMES_DIR;
    if (dir) fs.mkdirSync(dir, { recursive: true });
    for (const t of [0, 250, 500, 750, 1000, 1250, 1500, 1750, 2000]) {
      await page.evaluate((ms) => {
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; }
      }, t);
      const shot = await page.screenshot({ type: "png" });
      if (dir) fs.writeFileSync(path.join(dir, `frame-${String(t).padStart(4, "0")}ms.png`), shot);
      check(`frame at ${t} ms captured`, shot.length > 1000);
    }
    await ctx.close();
  }

  /* 3. Reduced motion: logo only, still, gone after 0.9 s */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", locale: "en-MY" });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await sleep(300);
    check("reduced motion: data-motion is reduce", (await page.getAttribute("html", "data-motion")) === "reduce");
    check("reduced motion: logo visible", (await style(page, ".rl-splash__mark", "visibility")) === "visible");
    check("reduced motion: people have no animation", (await style(page, ".rl-splash__p1", "animationName")) === "none");
    check("reduced motion: wordmark is hidden", (await style(page, ".rl-splash__word", "display")) === "none");
    await sleep(1000);
    check("reduced motion: splash gone after 0.9 s", (await style(page, ".rl-splash", "visibility")) === "hidden");
    await ctx.close();
  }

  /* 4. No JavaScript: nothing shows, the page keeps its noscript text */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: "domcontentloaded" });
    check("no JavaScript: splash is not displayed", (await style(page, ".rl-splash", "display")) === "none");
    check("no JavaScript: noscript message shows", await page.isVisible("noscript h1, main h1"));
    await ctx.close();
  }

  /* 5. Bahasa Melayu browser: the Malay tagline, not the English one */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "ms-MY" });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await sleep(200);
    check("Malay browser: tagline is Bahasa Melayu", (await style(page, ".rl-splash__ms", "display")) !== "none" && (await style(page, ".rl-splash__en", "display")) === "none");
    await ctx.close();
  }

  /* 6. Dark theme: the splash takes the page's dark background */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: "dark", deviceScaleFactor: 2, locale: "en-MY" });
    const page = await ctx.newPage();
    await page.goto(base, { waitUntil: "domcontentloaded" });
    await sleep(100);
    check("dark theme: splash background is the dark page colour", (await style(page, ".rl-splash", "backgroundColor")) === "rgb(14, 15, 20)");
    if (process.env.SPLASH_FRAMES_DIR) {
      await page.evaluate(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = 1000; } });
      fs.writeFileSync(path.join(process.env.SPLASH_FRAMES_DIR, "dark-frame-1000ms.png"), await page.screenshot({ type: "png" }));
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed} of ${results.length} checks passed`);
process.exit(failed ? 1 : 0);
