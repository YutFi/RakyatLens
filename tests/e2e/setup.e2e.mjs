// The setup guide and alerts in a real browser (Chromium via Playwright), with the parts a test cannot reach faked:
//   - the push service (Google/Apple/Mozilla): PushManager.subscribe is replaced by a fake that returns a subscription, and
//     /api/push/* is answered by a recording mock. Everything else is the real page, the real service worker, real
//     Notification permission and real notifications (read back with registration.getNotifications()).
//   - a push arriving: delivered to the real service worker through the DevTools protocol (ServiceWorker.deliverPushMessage).
// What this CANNOT show: that Apple's or Google's push service delivers to a phone, how iOS or Android draw the permission
// prompt, or the iPhone Home Screen install. Those are listed in docs/ALERTS.md as checks to do on real devices.
//   NODE_PATH=$(npm root -g) node tests/e2e/setup.e2e.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { start } from "./preview_server.mjs";

const results = [];
const check = (name, ok, extra = "") => { results.push([name, !!ok]); console.log((ok ? "PASS " : "FAIL ") + name + (ok ? "" : "  " + extra)); };
const PORT = 8161;
const srv = await start(PORT, "fresh");
const browser = await chromium.launch({ channel: "chromium" });   // the full (new headless) Chromium: the old headless shell reports Notification.permission as denied
const KEY = "BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A";
const UA = {
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
};

/* A fresh phone. opts: ua, lang, geo (position), notifications (grant the permission), prefs (saved in localStorage first),
 * noPush (a Safari tab: no Notification, no PushManager), standalone (iPhone Home Screen app), keyStatus (what /api/push/key answers). */
async function open({ ua = "android", lang = "en", geo = { latitude: 3.0738, longitude: 101.5183 }, notifications = true, prefs = {}, noPush = false, standalone = false, keyStatus = 200, home = "#/home" } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, userAgent: UA[ua], locale: lang === "ms" ? "ms-MY" : "en-MY", hasTouch: true,
    ...(geo ? { geolocation: geo } : {}), permissions: ["geolocation", ...(notifications ? ["notifications"] : [])],
  });
  await ctx.addInitScript((p) => {
    if (!sessionStorage.getItem("__seeded")) { for (const [k, v] of Object.entries(p.prefs)) localStorage.setItem("rl." + k, typeof v === "string" ? v : JSON.stringify(v)); sessionStorage.setItem("__seeded", "1"); }
    if (p.noPush) { delete window.Notification; delete window.PushManager; }
    if (p.standalone) Object.defineProperty(navigator, "standalone", { value: true });
    if (window.PushManager) {
      PushManager.prototype.getSubscription = async function () { return window.__sub || null; };
      PushManager.prototype.subscribe = async function (o) {
        window.__subscribeArgs = { userVisibleOnly: o.userVisibleOnly, keyBytes: o.applicationServerKey.byteLength };
        window.__sub = { endpoint: "https://fcm.googleapis.com/fcm/send/e2e-device", options: { applicationServerKey: o.applicationServerKey },
          toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "BAEC", auth: "AAAA" } }; }, async unsubscribe() { window.__sub = null; return true; } };
        return window.__sub;
      };
    }
  }, { prefs: { lang, ...prefs }, noPush, standalone });
  const api = [];
  await ctx.route("**/api/push/**", async (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    api.push({ path, method: req.method(), body: req.postData() ? JSON.parse(req.postData()) : null });
    if (path === "/api/push/key") return route.fulfill(keyStatus === 200 ? { status: 200, contentType: "application/json", body: JSON.stringify({ publicKey: KEY }) } : { status: keyStatus, contentType: "application/json", body: '{"error":"push_not_configured"}' });
    return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|api\.data\.gov|open-meteo|ERR_/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${PORT}/${home}`);
  await page.waitForSelector("#view h1");
  return { ctx, page, errors, api };
}
const sheetRaw = (page, ms = 9000) => page.waitForSelector("dialog.rl-sheet[open]", { timeout: ms });
/* Waits for the guide and moves past its About screen (Get started), so the older checks see the first real step. */
const sheet = async (page, ms = 9000, opts = {}) => {
  const el = await sheetRaw(page, ms);
  const begin = page.locator("dialog.rl-sheet [data-focus-id=setup-begin]");
  if ((await begin.count()) > 0) await begin.click();
  // An Android browser tab then offers the Home Screen first: older checks skip that step (Not now / Next).
  const skip = page.locator("dialog.rl-sheet [data-focus-id=setup-add-next]");
  if (!opts.keepAdd) { try { await skip.waitFor({ timeout: 700 }); await skip.click(); } catch { /* not an Android tab */ } }
  return el;
};
const text = (page) => page.locator("dialog.rl-sheet").innerText();
const notes = (page) => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, data: n.data })));
const click = (page, name) => page.locator("dialog.rl-sheet").getByRole("button", { name }).click();
const ls = (page, k) => page.evaluate((key) => localStorage.getItem("rl." + key), k);

try {
  // 0. The About screen opens the guide: what the app is for, then Get started or Skip the setup.
  {
    const { ctx, page, errors } = await open();
    await sheetRaw(page);
    const t = await text(page);
    check("the guide opens on 'Welcome to RakyatLens' with the tagline", /Welcome to RakyatLens/.test(t) && /Made in Malaysia, Only for Malaysian\./.test(t), t);
    check("About: three numbered points say what the app does (glance, toolkit, alerts)", (await page.locator("dialog.rl-sheet .rl-loc__points li").count()) === 3 && /Today at a glance/.test(t) && /everyday toolkit/.test(t) && /Alerts that say what they are about/.test(t), t);
    check("About: says it is free, has no account and is not a government service", /No account, no ads, no paid AI/.test(t) && /not a government service/.test(t), t);
    check("About: is not counted as a step (no 'Step n of N')", !/Step \d of/.test(t));
    check("About: the logo is decoration (empty alt text)", (await page.locator("dialog.rl-sheet img.rl-loc__logo").getAttribute("alt")) === "");
    check("About: the primary button is 'Get started' and 'Skip the setup' is also offered", (await page.locator("dialog.rl-sheet").getByRole("button", { name: "Get started" }).count()) === 1 && (await page.locator("dialog.rl-sheet").getByRole("button", { name: "Skip the setup" }).count()) === 1);
    const box = await page.locator("dialog.rl-sheet [data-focus-id=setup-begin]").boundingBox();
    check("About: the Get started button is at least 44 px tall", box && box.height >= 44, JSON.stringify(box));
    check("About: nothing was asked yet (no location, no notification)", (await ls(page, "area")) === null && (await ls(page, "alerts")) === null);
    await click(page, "Get started");
    await page.waitForSelector("text=Add RakyatLens to your Home Screen");
    check("Get started goes to step 1 of 3 (an Android tab: add to the Home Screen first)", /Step 1 of 3/.test(await text(page)));
    check("About: no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open();
    await sheetRaw(page);
    await click(page, "Skip the setup");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("Skip the setup closes the guide, remembers it, and asks for nothing", (await ls(page, "setup")) === "done" && (await ls(page, "area")) === null && (await ls(page, "alerts")) === null);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ lang: "ms" });
    await sheetRaw(page);
    const t = await text(page);
    check("BM: the About screen is in Bahasa Melayu", /Selamat datang ke RakyatLens/.test(t) && /Dibuat di Malaysia, Hanya untuk Rakyat Malaysia\./.test(t) && /Mulakan/.test(t) && /Langkau persediaan/.test(t) && !/Get started/.test(t), t);
    await ctx.close();
  }
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-MY", permissions: ["geolocation"] });
    await ctx.addInitScript(() => { localStorage.setItem("rl.lang", "en"); });
    const page = await ctx.newPage();
    await page.goto(`http://localhost:${PORT}/#/home`);
    await sheetRaw(page);
    await page.waitForTimeout(900);   // the pop-up slides in: measure it once it has settled
    const r = await page.locator("dialog.rl-sheet").boundingBox();
    check("laptop: the About screen fits on screen without scrolling off", r && r.y >= 0 && r.y + r.height <= 800, JSON.stringify(r));
    const free = await page.locator("dialog.rl-sheet .rl-loc__privacy").boundingBox(), act = await page.locator("dialog.rl-sheet .rl-loc__actions").boundingBox();
    check("laptop: the whole About screen fits, the 'Free' line is not hidden behind the buttons", free && act && free.y + free.height <= act.y + 1, JSON.stringify({ free, act }));
    check("laptop: Get started is in view", await page.locator("dialog.rl-sheet [data-focus-id=setup-begin]").isVisible());
    await ctx.close();
  }

  // 0b. Add to Home Screen (Android browser tab): the browser's own prompt when it has one, else the two taps by hand.
  {
    const { ctx, page, errors } = await open();
    await sheet(page, 9000, { keepAdd: true });
    let t = await text(page);
    check("Android tab: step 1 of 3 offers to add RakyatLens to the Home Screen", /Step 1 of 3/.test(t) && /Add RakyatLens to your Home Screen/.test(t), t);
    check("Android tab, no install prompt yet: shows the two taps to do it by hand and a Next button", /three dots/.test(t) && /Add to Home screen, or Install app/.test(t) && (await page.locator("dialog.rl-sheet").getByRole("button", { name: "Next" }).count()) === 1, t);
    // the browser fires beforeinstallprompt a moment later: the screen offers the real button
    await page.evaluate(() => { const e = new Event("beforeinstallprompt"); e.prompt = async () => { window.__prompted = true; }; e.userChoice = Promise.resolve({ outcome: "accepted" }); window.dispatchEvent(e); });
    await page.waitForSelector("dialog.rl-sheet [data-focus-id=setup-add-app]", { timeout: 3000 });
    check("Android tab: when the browser offers its prompt, 'Add to Home Screen' and 'Not now' are shown", /Not now/.test(await text(page)) && !/three dots/.test(await text(page)));
    await click(page, "Add to Home Screen");
    await page.waitForSelector("text=RakyatLens is on your Home Screen");
    check("Android tab: tapping it shows the browser's prompt, then a confirmation", await page.evaluate(() => window.__prompted === true));
    await click(page, "Next");
    await page.waitForSelector("text=Allow location");
    check("after the Home Screen step comes the location step (step 2 of 3)", /Step 2 of 3/.test(await text(page)));
    check("Home Screen step: no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open();
    await sheet(page, 9000, { keepAdd: true });
    await page.evaluate(() => { const e = new Event("beforeinstallprompt"); e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: "dismissed" }); window.dispatchEvent(e); });
    await page.waitForSelector("dialog.rl-sheet [data-focus-id=setup-add-app]", { timeout: 3000 });
    await click(page, "Add to Home Screen");
    await page.waitForSelector("text=You can add it later from your browser");
    check("Home Screen prompt dismissed: says so kindly and stays on the step", /Step 1 of 3/.test(await text(page)));
    check("after a dismissed prompt the manual taps are shown and Next moves on", /three dots/.test(await text(page)));
    await click(page, "Next");
    await page.waitForSelector("text=Allow location");
    check("Next moves on to the location step", /Step 2 of 3/.test(await text(page)));
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ lang: "ms" });
    await sheet(page, 9000, { keepAdd: true });
    const t = await text(page);
    check("BM: the Home Screen step is in Bahasa Melayu", /Tambah RakyatLens ke Skrin Utama anda/.test(t) && /tiga titik/.test(t) && !/Add RakyatLens/.test(t), t);
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ prefs: { area: { state: "selangor" } } });
    await sheet(page, 9000, { keepAdd: true });
    check("Android tab with a saved state: Home Screen, then alerts (step 1 of 2)", /Step 1 of 2/.test(await text(page)) && /Add RakyatLens to your Home Screen/.test(await text(page)));
    await ctx.close();
  }

  // 1. Android, the whole path: splash first, then location, then notifications; a welcome notification; a pushed alert.
  {
    const { ctx, page, errors, api } = await open();
    await page.waitForTimeout(900);
    check("the guide waits for the splash to finish", (await page.locator("dialog.rl-sheet").count()) === 0 && (await page.locator(".rl-splash").evaluate((el) => getComputedStyle(el).visibility !== "hidden")));
    await sheet(page);
    check("the guide opens after the splash has gone", await page.evaluate(() => getComputedStyle(document.querySelector(".rl-splash")).visibility === "hidden" || getComputedStyle(document.querySelector(".rl-splash")).display === "none"));
    let t = await text(page);
    check("step 2 of 3 asks for the location and says it stays on the device", /Step 2 of 3/.test(t) && /Allow your location|Show cards for your state/.test(t) && /stays on this device/.test(t), t);
    check("the guide is a modal dialog titled 'Set up RakyatLens'", await page.locator("dialog.rl-sheet").evaluate((el) => el.open && document.getElementById(el.getAttribute("aria-labelledby")).textContent === "Set up RakyatLens"));
    await click(page, "Allow location");
    await page.waitForSelector("text=You are in Selangor.");
    check("location allowed: the state is found", true);
    check("only the state id is saved; no coordinates anywhere", (await ls(page, "area")) === '{"state":"selangor","district":null}' && (await page.evaluate(() => Object.values(localStorage).every((v) => !/3\.07|101\.51|latitude|longitude/.test(v)))));
    await click(page, "Next");
    await page.waitForSelector("text=Get alerts that matter");
    t = await text(page);
    check("step 2 explains what alerts cover, names the state, and says what the server keeps", /Step 3 of 3/.test(t) && /thunderstorm, a flood or an official MetMalaysia warning affects Selangor/.test(t) && /alert address, your state name and your language/.test(t) && /No account, no name, no location/.test(t), t);
    await click(page, "Turn on alerts");
    await page.waitForSelector("text=Alerts are on");
    check("notifications allowed: 'Alerts are on' (push, with the app closed)", /even when RakyatLens is closed/.test(await text(page)));
    const sub = api.find((a) => a.path === "/api/push/subscribe");
    check("the server was told only the address, keys, state and language", !!sub && sub.body.state === "selangor" && sub.body.lang === "en" && sub.body.subscription.endpoint.includes("fcm.googleapis.com") && Object.keys(sub.body).sort().join() === "lang,prev,state,subscription", JSON.stringify(sub));
    check("subscribe was called with userVisibleOnly and the server's 65-byte key", JSON.stringify(await page.evaluate(() => window.__subscribeArgs)) === '{"userVisibleOnly":true,"keyBytes":65}');
    const n = await notes(page);
    check("a welcome notification says what alerts will cover", n.some((x) => x.title === "Alerts are on for Selangor" && /thunderstorm, a flood or an official MetMalaysia warning affects Selangor/.test(x.body)), JSON.stringify(n));
    await click(page, "Done");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("closing the guide is remembered", (await ls(page, "setup")) === "done" && (await ls(page, "alerts")) === "on");

    // Settings shows the real state of things and can send a test through the server.
    await page.goto(`http://localhost:${PORT}/#/settings`);
    await page.waitForSelector("#alerts-card");
    check("Settings > Alerts says it is on, for the state, with the app closed", /On for Selangor\. Alerts reach you even when the app is closed\./.test(await page.locator("#alerts-card").innerText()));
    await page.locator("#alerts-card").getByRole("button", { name: "Send a test alert" }).click();
    await page.waitForSelector("text=Test alert sent from our server");
    check("the test alert goes through the server route", api.some((a) => a.path === "/api/push/test" && a.body.state === "selangor" && a.body.endpoint.includes("e2e-device")));

    // A push arrives while the app is closed: delivered to the real service worker.
    const cdp = await ctx.newCDPSession(page);
    const regsP = new Promise((res) => cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { if (e.registrations.length) res(e.registrations); }));
    await cdp.send("ServiceWorker.enable");
    const regs = await Promise.race([regsP, new Promise((_, rej) => setTimeout(() => rej(new Error("no service worker registration reported")), 8000))]);
    const registrationId = regs.find((r) => r.scopeURL.startsWith(`http://localhost:${PORT}`))?.registrationId;
    const pushed = { title: "Flood alert: Selangor", body: "River gauges in Selangor: 1 at Danger. Do not cross floodwater. Open the Heads-up card for details.", tag: "flood:selangor", lang: "en", url: "/#/home?alert=1" };
    await cdp.send("ServiceWorker.deliverPushMessage", { origin: `http://localhost:${PORT}`, registrationId, data: JSON.stringify(pushed) });
    let shown;
    for (let i = 0; i < 40 && !shown; i++) { shown = (await notes(page)).find((x) => x.title === "Flood alert: Selangor"); if (!shown) await page.waitForTimeout(250); }
    check("a pushed alert shows as a notification with its title, body and tag", shown && shown.body === pushed.body && shown.tag === "flood:selangor" && shown.data.url === "/#/home?alert=1", "got " + JSON.stringify(shown));
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "rl-open", url: "/#/home?alert=1" } })));
    await page.waitForFunction(() => location.hash === "#/home?alert=1");
    check("the page follows a tapped notification to the Home screen", true);

    // Another visit: no guide. "Run the setup guide again" brings it back.
    await page.goto(`http://localhost:${PORT}/#/home`);
    await page.reload(); await page.waitForSelector("#view h1");
    await page.waitForTimeout(4200);
    check("a second visit does not show the guide again", (await page.locator("dialog.rl-sheet").count()) === 0);
    await page.goto(`http://localhost:${PORT}/#/settings`);
    await page.waitForSelector("#alerts-card");
    await page.locator("#alerts-card").getByRole("button", { name: "Run the setup guide again" }).click();
    await sheet(page, 3000);
    check("'Run the setup guide again' in Settings opens it (About, Home Screen, then alerts only: the state is saved)", /Get alerts that matter/.test(await text(page)) && /Step 2 of 2/.test(await text(page)) && !/Allow location/.test(await text(page)));
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    // turn alerts off: the server record goes
    await page.locator("#alerts-card").getByRole("button", { name: "Turn off alerts" }).click();
    await page.waitForFunction(() => /Off\./.test(document.querySelector("#alerts-card").innerText));
    check("turning alerts off deletes the record on the server and in the browser", api.some((a) => a.path === "/api/push/unsubscribe" && a.body.state === "selangor") && (await ls(page, "push")) === null && (await page.evaluate(() => window.__sub)) === null);
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 2. iPhone in a Safari tab: no Notification, no PushManager. The guide says to add the app to the Home Screen first.
  {
    const { ctx, page, errors } = await open({ ua: "iphone", noPush: true });
    await sheet(page);
    const t = await text(page);
    check("iPhone tab: the first step is adding the app to the Home Screen, with three steps", /Add RakyatLens to your Home Screen/.test(t) && (await page.locator(".rl-loc__steps li").count()) === 3 && /Add to Home Screen/.test(t) && /iOS 16\.4/.test(t), t);
    check("iPhone tab: no location is asked here (the Home Screen app keeps its own copy)", !/Allow location/.test(t) && /asks for your location and for alerts again/.test(t));
    check("iPhone tab: the page is not left with a broken Notification call", (await page.evaluate(() => typeof Notification)) === "undefined");
    await click(page, "Continue in the browser without alerts");
    await page.waitForSelector("text=Allow location");
    check("iPhone tab: 'continue in the browser' goes on to the location step, the last one (no alerts step follows)", /Step 2 of 2/.test(await text(page)) && /Allow location/.test(await text(page)));
    await click(page, "Skip for now");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("iPhone tab: it never offers notifications that cannot work", (await ls(page, "alerts")) === null);
    await page.goto(`http://localhost:${PORT}/#/settings`);
    await page.waitForSelector("#alerts-card");
    check("iPhone tab: Settings says alerts need the Home Screen app (iOS 16.4 or later)", /alerts need RakyatLens on the Home Screen \(iOS 16\.4 or later\)/.test(await page.locator("#alerts-card").innerText()));
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }
  {
    const { ctx, page } = await open({ ua: "iphone", noPush: true });
    await sheet(page);
    await click(page, "Got it, I will open it from the Home Screen");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("iPhone tab: 'Got it' closes the guide and remembers it", (await ls(page, "setup")) === "done");
    await ctx.close();
  }

  // 3. iPhone, installed on the Home Screen: location, then alerts, the same as Android.
  {
    const { ctx, page, errors } = await open({ ua: "iphone", standalone: true });
    await sheet(page);
    check("iPhone Home Screen app: location first, then alerts (2 steps)", /Step 1 of 2/.test(await text(page)) && /Allow location/.test(await text(page)));
    await click(page, "Allow location");
    await page.waitForSelector("text=You are in Selangor.");
    await click(page, "Next");
    await click(page, "Turn on alerts");
    await page.waitForSelector("text=Alerts are on");
    check("iPhone Home Screen app: alerts turn on", true);
    check("no page errors", errors.length === 0, errors.join(" | "));
    await ctx.close();
  }

  // 4. Location denied: choose the state from the list instead; the guide still carries on to alerts.
  {
    const { ctx, page } = await open({ geo: null });
    await ctx.clearPermissions();
    await ctx.grantPermissions(["notifications"]);
    await sheet(page);
    await page.waitForTimeout(600);   // a blocked location is noticed right away and goes straight to the list; otherwise the button is there
    const pick = page.locator("dialog.rl-sheet").getByRole("button", { name: "Choose my state instead" });
    if (await pick.count()) await pick.click();
    await page.selectOption("#setup-state", "kelantan");
    await click(page, "Save my state");
    await page.waitForSelector("text=You are in Kelantan.");
    check("choosing a state by hand works and is saved", (await ls(page, "area")) === '{"state":"kelantan","district":null}');
    await click(page, "Next");
    await page.waitForSelector("text=Get alerts that matter");
    check("the alerts step names the chosen state", /affects Kelantan/.test(await text(page)));
    await ctx.close();
  }

  // 5. Notifications refused: a clear screen, with the way to allow them on this platform.
  {
    const { ctx, page, api } = await open({ notifications: false, prefs: { area: { state: "perak" } } });
    await sheet(page);
    check("a saved state skips the location step", /Step 2 of 2/.test(await text(page)) && !/Allow location/.test(await text(page)) && /Get alerts that matter/.test(await text(page)));
    await click(page, "Turn on alerts");
    await page.waitForSelector("text=Notifications are blocked");
    check("blocked: tells an Android user where to allow them, and offers Try again", /Permissions/.test(await text(page)) && (await page.getByRole("button", { name: "Try again" }).count()) === 1, await text(page));
    check("blocked: nothing was registered on the server", !api.some((a) => a.path === "/api/push/subscribe"));
    await ctx.close();
  }

  // 6. The server has no push keys yet: honest about it, and the page-open fallback really shows the alert.
  {
    const { ctx, page, api } = await open({ keyStatus: 503, prefs: { area: { state: "selangor" } } });
    await sheet(page);
    await click(page, "Turn on alerts");
    await page.waitForSelector("text=Alerts are on while the app is open");
    const t = await text(page);
    check("no keys: says alerts show only while the app is open, and why", /not switched on for this site yet/.test(t), t);
    check("no keys: nothing was registered on the server", !api.some((a) => a.path === "/api/push/subscribe"));
    await click(page, "Done");
    let flood;
    for (let i = 0; i < 80 && !flood; i++) { flood = (await notes(page)).find((x) => x.title === "Flood alert: Selangor"); if (!flood) await page.waitForTimeout(250); }
    check("page-open fallback: the Heads-up's river at Danger became a notification that says what it is about", flood && /River gauges in Selangor: 1 at Danger/.test(flood.body) && /Heads-up card/.test(flood.body), JSON.stringify(flood));
    await ctx.close();
  }

  // 7. Bahasa Melayu throughout.
  {
    const { ctx, page } = await open({ lang: "ms" });
    await sheet(page);
    check("BM: the guide is in Bahasa Melayu", /Sediakan RakyatLens/.test(await text(page)) && /Langkah 2 daripada 3/.test(await text(page)));
    await click(page, "Benarkan lokasi");
    await page.waitForSelector("text=Anda berada di Selangor.");
    await click(page, "Seterusnya");
    await click(page, "Hidupkan amaran");
    await page.waitForSelector("text=Amaran dihidupkan");
    const n = await notes(page);
    check("BM: the welcome notification is in Bahasa Melayu and names the state", n.some((x) => x.title === "Amaran dihidupkan untuk Selangor" && /Setiap amaran menyatakan perkara yang berlaku/.test(x.body)), JSON.stringify(n));
    await ctx.close();
  }

  // 8. Closing the guide any way is remembered; the focus trap and keyboard work like every other pop-up.
  {
    const { ctx, page } = await open();
    await sheet(page);
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog.rl-sheet", { state: "detached" });
    check("Escape closes the guide and it is remembered", (await ls(page, "setup")) === "done");
    await ctx.close();
  }
  // 9. Someone who has already been through the guide and has no state still gets the older once-per-visit pop-up.
  {
    const { ctx, page } = await open({ prefs: { setup: "done" } });
    await sheet(page);
    check("guide done, no state: the older location pop-up appears instead", (await text(page)).includes("Show cards for your state") && !/Set up RakyatLens/.test(await text(page)));
    await ctx.close();
  }
} catch (e) {
  results.push(["unexpected error", false]);
  console.log("FAIL unexpected error: " + (e && e.stack || e));
} finally {
  await browser.close();
  srv.close();
  const failed = results.filter(([, ok]) => !ok);
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed`);
  process.exitCode = failed.length ? 1 : 0;
}
