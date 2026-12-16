// Alerts on the page side: the rules and wording (alerts.js), the push client (push.js), the setup guide's decisions
// (setup-guide.js), and the service worker's push handler. The Worker side is in tests/worker_push.test.mjs and the browser
// flow in tests/e2e/setup.e2e.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { evaluateAlerts, alertText, testText } from "../public/rl/alerts.js";
import { DICTS } from "../public/rl/i18n.js";
import { pushSupport, detectPlatform, createAlerts, b64uToBytes } from "../public/rl/push.js";
import { stepsFor } from "../public/rl/setup-guide.js";
import { createStore, memoryStorage } from "../public/rl/store.js";

const read = (f) => fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const T = (lang) => DICTS[lang];

/* ---------- rules ---------- */
const flood = (danger, extra = {}) => ({ scope: "state", stateId: "selangor", danger, warning: 0, alert: 0, worst: [{ status: "Danger", river: "Sg. Klang", station: "Jambatan X", district: "Klang" }], ...extra });
const wx = (code, rainChance) => ({ temp: 30, code, rainChance, time: "2026-12-14T10:00", days: [] });
const base = { stateId: "selangor", today: "2026-12-14", hour: 10 };

test("rules: nothing urgent means no alert, and a missing feed means no alert", () => {
  assert.deepEqual(evaluateAlerts({ ...base }), []);
  assert.deepEqual(evaluateAlerts({ ...base, flood: flood(0), weather: wx(3, 20), warnings: { items: [] } }), []);
  assert.deepEqual(evaluateAlerts({ ...base, flood: null, weather: null, warnings: null }), []);
  assert.deepEqual(evaluateAlerts({ ...base, stateId: "nowhere", flood: flood(2) }), []);
});

test("rules: they are the Heads-up card's red rules (river at Danger, thunderstorm, rain falling or likely)", () => {
  assert.deepEqual(evaluateAlerts({ ...base, flood: flood(2) }).map((a) => a.kind), ["flood"]);
  assert.deepEqual(evaluateAlerts({ ...base, weather: wx(95, 40) }).map((a) => a.kind), ["storm"]);
  assert.deepEqual(evaluateAlerts({ ...base, weather: wx(3, 60) }).map((a) => a.kind), ["rain"]);     // 60% chance: the card turns red
  assert.deepEqual(evaluateAlerts({ ...base, weather: wx(3, 59) }).map((a) => a.kind), []);           // 59%: yellow at most, no alert
  assert.deepEqual(evaluateAlerts({ ...base, weather: wx(61, 10) }).map((a) => a.kind), ["rain"]);    // raining right now
  assert.equal(evaluateAlerts({ ...base, weather: wx(61, 10) })[0].now, true);
  // a storm is one alert, not a storm plus a rain alert
  assert.deepEqual(evaluateAlerts({ ...base, weather: wx(99, 95) }).map((a) => a.kind), ["storm"]);
  // a river at Warning or Alert (not Danger) does not turn the card red, so it is not an alert
  assert.deepEqual(evaluateAlerts({ ...base, flood: flood(0, { warning: 2, alert: 1 }) }), []);
});

test("rules: official warnings are alerts, most urgent kinds first, with a stable signature", () => {
  const w = { items: [{ title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir", kind: "rain", until: "2026-12-14T18:00:00", text_en: "x" }] };
  const all = evaluateAlerts({ ...base, flood: flood(1), weather: wx(95, 90), warnings: w });
  assert.deepEqual(all.map((a) => a.kind), ["flood", "storm", "warning"]);
  assert.equal(all[0].sig, "flood:selangor");
  assert.equal(all[1].sig, "storm:selangor:2026-12-14");
  assert.equal(evaluateAlerts({ ...base, warnings: w })[0].sig, evaluateAlerts({ ...base, warnings: w })[0].sig);
  assert.notEqual(evaluateAlerts({ ...base, warnings: w })[0].sig, evaluateAlerts({ ...base, warnings: { items: [{ ...w.items[0], until: "2026-12-14T21:00:00" }] } })[0].sig, "a new end time is a new warning");
});

test("rules: 'rain is likely' waits for the morning (22:00 to 06:00); floods, storms and official warnings never wait", () => {
  for (const hour of [22, 23, 0, 5]) {
    assert.deepEqual(evaluateAlerts({ ...base, hour, weather: wx(3, 90) }), [], "rain at " + hour);
    assert.equal(evaluateAlerts({ ...base, hour, weather: wx(95, 90) })[0].kind, "storm");
    assert.equal(evaluateAlerts({ ...base, hour, flood: flood(1) })[0].kind, "flood");
  }
  assert.equal(evaluateAlerts({ ...base, hour: 6, weather: wx(3, 90) })[0].kind, "rain");
});

/* ---------- wording ---------- */
const place = "Selangor";

test("wording: every notification says what it is about, names the place, and points at the Heads-up card (EN)", () => {
  const list = evaluateAlerts({ ...base, flood: flood(2), weather: wx(95, 90), warnings: { items: [{ title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir", kind: "rain", until: "2026-12-14T18:00:00", text_en: "x" }] } });
  const texts = list.map((a) => alertText(a, "en", T("en")));
  assert.equal(texts[0].title, "Flood alert: Selangor");
  assert.equal(texts[1].title, "Thunderstorm alert: Selangor");
  assert.equal(texts[2].title, "Thunderstorm Warning: Selangor");
  for (const x of texts) {
    assert.ok(x.title.includes(place), x.title);
    assert.match(x.body, /Heads-up card/, x.body);
    assert.ok(x.body.length <= 260, "short enough for a lock screen: " + x.body.length);
    assert.doesNotMatch(x.title + x.body, /\[|\{|undefined|NaN/, "no gaps in the text");
  }
  assert.match(texts[0].body, /River gauges in Selangor: 2 at Danger\. Highest: Jambatan X, Sg\. Klang \(Klang\), Danger\./);
  assert.match(texts[2].body, /Official MetMalaysia warning, until/);
  assert.equal(texts[0].tag, "flood:selangor");
});

test("wording: Bahasa Melayu text exists for every kind, uses the BM warning title, and has no English left over", () => {
  const list = evaluateAlerts({ ...base, flood: flood(1), weather: wx(61, 10), warnings: { items: [{ title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir", kind: "rain", until: "2026-12-14T18:00:00", text_en: "x" }] } });
  const ms = list.map((a) => alertText(a, "ms", T("ms")));
  assert.deepEqual(ms.map((x) => x.title), ["Amaran banjir: Selangor", "Amaran Ribut Petir: Selangor", "Amaran hujan: Selangor"]);
  for (const x of ms) { assert.match(x.body, /kad Perhatian/); assert.doesNotMatch(x.title + x.body, /Heads-up|\[|\{/); }
});

test("wording: the test and welcome notifications say they are a test or a welcome and what real alerts cover", () => {
  const tst = testText("test", "en", T("en"), "perak"), wel = testText("welcome", "en", T("en"), "perak");
  assert.match(tst.title, /test/i); assert.match(tst.body, /Perak/); assert.match(tst.body, /This is a test/);
  assert.match(wel.title, /Alerts are on for Perak/); assert.match(wel.body, /thunderstorm, a flood or an official MetMalaysia warning affects Perak/);
  assert.match(testText("test", "ms", T("ms"), null).body, /negeri anda/, "no state yet: a plain phrase, not a gap");
});

test("i18n: the alert and setup dictionaries have the same keys in both languages, with the same {placeholders}", async () => {
  for (const name of ["alerts", "setup"]) {
    const en = (await import(`../public/rl/i18n/${name}.en.js`)).default, ms = (await import(`../public/rl/i18n/${name}.ms.js`)).default;
    assert.deepEqual(Object.keys(en).sort(), Object.keys(ms).sort(), name);
    for (const k of Object.keys(en)) assert.deepEqual((en[k].match(/\{\w+\}/g) || []).sort(), (ms[k].match(/\{\w+\}/g) || []).sort(), name + "." + k);
  }
});

/* ---------- platform and the push client ---------- */
const ua = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36",
  desktop: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
};
const env = ({ agent, standalone = false, push = true, notification = true, permission = "default" }) => {
  const nav = { userAgent: ua[agent], maxTouchPoints: agent === "desktop" ? 0 : 5, serviceWorker: {}, standalone: agent === "iphone" ? standalone : undefined };
  const win = { isSecureContext: true, matchMedia: () => ({ matches: standalone && agent !== "iphone" }) };
  if (notification) win.Notification = { permission, requestPermission: async () => permission };
  if (push) win.PushManager = function PushManager() {};
  return { nav, win };
};

test("platform: an iPhone browser tab needs the app installed; the installed app and Android do not", () => {
  const a = env({ agent: "iphone", push: false, notification: false });
  assert.deepEqual({ ...pushSupport(a.nav, a.win) }, { os: "ios", standalone: false, notifications: false, push: false, needsInstall: true });
  const b = env({ agent: "iphone", standalone: true });
  assert.deepEqual({ ...pushSupport(b.nav, b.win) }, { os: "ios", standalone: true, notifications: true, push: true, needsInstall: false });
  const c = env({ agent: "android" });
  assert.deepEqual({ ...pushSupport(c.nav, c.win) }, { os: "android", standalone: false, notifications: true, push: true, needsInstall: false });
  const d = env({ agent: "desktop" });
  assert.equal(pushSupport(d.nav, d.win).os, "other");
  const e = env({ agent: "desktop", push: false });
  assert.deepEqual([pushSupport(e.nav, e.win).notifications, pushSupport(e.nav, e.win).push], [true, false]);
  assert.equal(detectPlatform({ userAgent: "Macintosh", maxTouchPoints: 5 }, {}).os, "ios", "iPadOS asks for the desktop site");
});

test("guide: which steps apply on which device", () => {
  const s = (agent, o = {}, hasState = false) => { const e = env({ agent, ...o }); return stepsFor({ support: pushSupport(e.nav, e.win), hasState }); };
  assert.deepEqual(s("android"), ["addapp", "location", "alerts"], "an Android browser tab offers the Home Screen first");
  assert.deepEqual(s("android", {}, true), ["addapp", "alerts"]);
  assert.deepEqual(s("android", { standalone: true }), ["location", "alerts"], "already installed: no Home Screen step");
  assert.deepEqual(s("iphone", { push: false, notification: false }), ["install", "location"]);
  assert.deepEqual(s("iphone", { standalone: true }), ["location", "alerts"]);
  assert.deepEqual(s("desktop", { push: false, notification: false }, true), [], "nothing to ask: the guide does not open");
});

/* A browser with a push service: enough of ServiceWorkerRegistration and PushManager to follow the whole flow. */
function fakeBrowser({ permission = "default", answer = "granted", key = "BAAA", subscribeFails = false } = {}) {
  const calls = [];
  let sub = null;
  const reg = {
    pushManager: {
      async getSubscription() { return sub; },
      async subscribe(o) {
        calls.push(["subscribe", o.userVisibleOnly, o.applicationServerKey.length]);
        if (subscribeFails) throw new Error("push service unreachable");
        sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", options: { applicationServerKey: o.applicationServerKey.buffer }, toJSON: () => ({ endpoint: sub.endpoint, keys: { p256dh: "p", auth: "a" } }), async unsubscribe() { calls.push(["unsubscribe"]); sub = null; return true; } };
        return sub;
      },
    },
    async showNotification(title, o) { calls.push(["show", title, o.tag, o.body]); },
  };
  const win = { isSecureContext: true, matchMedia: () => ({ matches: true }), PushManager: function () {}, Notification: { permission, requestPermission: async () => { calls.push(["ask"]); win.Notification.permission = answer; return answer; } } };
  const nav = { userAgent: ua.android, maxTouchPoints: 5, serviceWorker: { ready: Promise.resolve(reg) } };
  const requests = [];
  const fetchFn = async (path, init = {}) => {
    requests.push([path, init.method || "GET", init.body ? JSON.parse(init.body) : null]);
    if (path === "/api/push/key") return key ? new Response(JSON.stringify({ publicKey: key }), { status: 200 }) : new Response("{}", { status: 503 });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  return { nav, win, fetchFn, calls, requests, reg };
}
const KEY = "BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A";   // 65 bytes, base64url

test("push client: the permission is asked first, then subscribe, then the server is told only the address, state and language", async () => {
  const b = fakeBrowser({ key: KEY });
  const store = createStore(memoryStorage(), b.nav);
  const alerts = createAlerts({ store, nav: b.nav, win: b.win, fetchFn: b.fetchFn });
  assert.equal(alerts.mode(), "off");
  const r = await alerts.enable({ stateId: "selangor", lang: "ms" });
  assert.deepEqual(r, { status: "push" });
  assert.deepEqual(b.calls.map((c) => c[0]), ["ask", "subscribe"], "the permission request comes first");
  assert.deepEqual(b.calls[1], ["subscribe", true, 65]);
  const sent = b.requests.find((x) => x[0] === "/api/push/subscribe");
  assert.deepEqual(Object.keys(sent[2]).sort(), ["lang", "prev", "state", "subscription"]);
  assert.equal(sent[2].state, "selangor");
  assert.equal(sent[2].lang, "ms");
  assert.equal(alerts.mode(), "push");
  assert.deepEqual(alerts.saved(), { e: "https://fcm.googleapis.com/fcm/send/abc", s: "selangor", l: "ms" });
  // turning off: the browser unsubscribes and the server's record is deleted
  await alerts.disable();
  assert.equal(alerts.mode(), "off");
  assert.ok(b.requests.some((x) => x[0] === "/api/push/unsubscribe" && x[2].endpoint === "https://fcm.googleapis.com/fcm/send/abc" && x[2].state === "selangor"));
  assert.ok(b.calls.some((c) => c[0] === "unsubscribe"));
  assert.equal(store.get("push"), null);
});

test("push client: denied, dismissed, no server key, no push in the browser, and a failing push service each end honestly", async () => {
  const run = async (opts, win) => {
    const b = fakeBrowser(opts);
    if (win) win(b);
    const store = createStore(memoryStorage(), b.nav);
    const alerts = createAlerts({ store, nav: b.nav, win: b.win, fetchFn: b.fetchFn });
    return { r: await alerts.enable({ stateId: "perak", lang: "en" }), alerts, b };
  };
  assert.deepEqual((await run({ answer: "denied" })).r, { status: "denied" });
  assert.deepEqual((await run({ answer: "default" })).r, { status: "dismissed" });
  const noKey = await run({ key: null });
  assert.deepEqual(noKey.r, { status: "local", why: "not_configured" });
  assert.equal(noKey.alerts.mode(), "local", "notifications are on; alerts show while the app is open");
  const noPush = await run({ key: KEY }, (b) => { delete b.win.PushManager; });
  assert.deepEqual(noPush.r, { status: "local", why: "no_push" });
  assert.deepEqual((await run({ key: KEY, subscribeFails: true })).r, { status: "local", why: "subscribe_failed" });
  // already blocked: no prompt is attempted
  const blocked = await run({ permission: "denied", answer: "denied" });
  assert.equal(blocked.r.status, "denied");
  assert.ok(!blocked.b.calls.some((c) => c[0] === "ask"), "a blocked site is not asked again");
});

test("push client: a changed state or language re-registers; an unchanged one does nothing; test uses the server when push is on", async () => {
  const b = fakeBrowser({ key: KEY });
  const store = createStore(memoryStorage(), b.nav);
  const alerts = createAlerts({ store, nav: b.nav, win: b.win, fetchFn: b.fetchFn });
  await alerts.enable({ stateId: "selangor", lang: "en" });
  b.requests.length = 0;
  await alerts.sync({ stateId: "selangor", lang: "en" });
  assert.equal(b.requests.filter((x) => x[0] === "/api/push/subscribe").length, 0, "nothing changed");
  await alerts.sync({ stateId: "kelantan", lang: "en" });
  const moved = b.requests.find((x) => x[0] === "/api/push/subscribe");
  assert.equal(moved[2].state, "kelantan"); assert.equal(moved[2].prev, "selangor");
  const t = await alerts.test({ stateId: "kelantan", lang: "en" });
  assert.deepEqual(t, { status: "sent", via: "push" });
  assert.ok(b.requests.some((x) => x[0] === "/api/push/test" && x[2].state === "kelantan"));
  // local mode: the test is shown from the page
  const b2 = fakeBrowser({ key: null });
  const a2 = createAlerts({ store: createStore(memoryStorage(), b2.nav), nav: b2.nav, win: b2.win, fetchFn: b2.fetchFn });
  await a2.enable({ stateId: "selangor", lang: "en" });
  assert.deepEqual(await a2.test({ stateId: "selangor", lang: "en" }), { status: "sent", via: "local" });
  assert.ok(b2.calls.some((c) => c[0] === "show" && /test/i.test(c[1])));
});

test("push client: turning alerts off never hangs, even with no service worker and no network", async () => {
  const b = fakeBrowser({ key: KEY });
  const store = createStore(memoryStorage(), b.nav);
  const alerts = createAlerts({ store, nav: { ...b.nav, serviceWorker: { ready: new Promise(() => {}) } }, win: b.win, fetchFn: () => new Promise(() => {}) });
  store.set("alerts", "on"); store.set("push", JSON.stringify({ e: "https://fcm.googleapis.com/fcm/send/abc", s: "selangor", l: "en" }));
  const t0 = Date.now();
  await alerts.disable();
  assert.ok(Date.now() - t0 < 6000, "gave up waiting");
  assert.equal(store.get("push"), null);
  assert.equal(alerts.mode(), "off");
});

test("b64uToBytes decodes a push key", () => { assert.equal(b64uToBytes(KEY).length, 65); });

/* ---------- the service worker ---------- */

function loadSw() {
  const handlers = {}, shown = [], opened = [], messages = [];
  const clientsList = [];
  const ctx = {
    self: null, URL, console, caches: {}, fetch: () => {},
    Response, Request, Headers,
  };
  ctx.self = ctx;
  ctx.addEventListener = (n, f) => { handlers[n] = f; };
  ctx.location = { origin: "https://rl.test" };
  ctx.navigator = { language: "en-MY" };
  ctx.registration = { showNotification: async (title, o) => { shown.push({ title, ...o }); } };
  ctx.clients = { matchAll: async () => clientsList, openWindow: async (u) => { opened.push(u); } };
  vm.createContext(ctx);
  vm.runInContext(read("sw.js"), ctx);
  return { handlers, shown, opened, messages, clientsList };
}
const run = async (h, e) => { const ps = []; await h({ ...e, waitUntil: (p) => ps.push(p) }); await Promise.all(ps); };

test("service worker: a push shows the notification it carries, in its language, with the alert's tag", async () => {
  const sw = loadSw();
  await run(sw.handlers.push, { data: { json: () => ({ title: "Flood alert: Selangor", body: "River gauges...", tag: "flood:selangor", lang: "en", url: "/#/home?alert=1" }) } });
  assert.equal(sw.shown.length, 1);
  assert.equal(sw.shown[0].title, "Flood alert: Selangor");
  assert.equal(sw.shown[0].tag, "flood:selangor");
  assert.equal(sw.shown[0].data.url, "/#/home?alert=1");
  assert.equal(sw.shown[0].icon, "/brand/icon-192.png");
});

test("service worker: a push that cannot be read STILL shows a notification (iPhone revokes permission otherwise)", async () => {
  const sw = loadSw();
  await run(sw.handlers.push, { data: null });
  await run(sw.handlers.push, { data: { json: () => { throw new Error("not json"); } } });
  await run(sw.handlers.push, { data: { json: () => ({ title: 5, body: {}, url: "https://evil.example" }) } });
  assert.equal(sw.shown.length, 3);
  for (const n of sw.shown) { assert.ok(n.title && n.body); assert.equal(n.data.url, "/#/home?alert=1", "only same-site addresses are followed"); }
});

test("service worker: tapping a notification focuses an open window and tells it where to go, or opens a new one", async () => {
  const sw = loadSw();
  const closed = [], posted = [];
  const click = { notification: { close: () => closed.push(1), data: { url: "/#/home?alert=1" } } };
  await run(sw.handlers.notificationclick, click);
  assert.deepEqual(sw.opened, ["/#/home?alert=1"]);
  sw.clientsList.push({ url: "https://rl.test/", focus: async () => posted.push("focus"), postMessage: (m) => posted.push(m) });
  await run(sw.handlers.notificationclick, click);
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), ["focus", { type: "rl-open", url: "/#/home?alert=1" }]);   // JSON: the worker runs in another realm
  assert.equal(sw.opened.length, 1, "no second window");
  assert.equal(closed.length, 2);
});

test("service worker: new files are precached and the version moved on", () => {
  const code = read("sw.js");
  for (const f of ["/rl/alerts.js", "/rl/push.js", "/rl/setup-guide.js", "/rl/alerts-local.js", "/rl/views/alerts-card.js", "/rl/i18n/alerts.en.js", "/rl/i18n/setup.ms.js"]) assert.ok(code.includes('"' + f + '"'), f);
  assert.match(code, /const VERSION\s*=\s*"rakyatlens-v149"/);
});
