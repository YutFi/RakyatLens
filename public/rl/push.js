/* Alerts on this device: permission, the push subscription, and the "alerts while the app is open" fallback.
 *
 * Three modes, kept in one preference (rl.alerts = "on" | "off") plus what was registered (rl.push):
 *   push   the browser is subscribed and the server knows the subscription and the state: alerts arrive with the app closed;
 *   local  notifications are allowed but there is no push (the server has no keys yet, or this browser cannot push):
 *          alerts show while the app is open (alerts-local.js);
 *   off    nothing.
 *
 * What the server learns, and only when push is on: the browser's push address (an opaque URL on Google, Apple or
 * Mozilla's push service), the state id and the language. Never a position, a name, or an account. Turning alerts off, or
 * "Clear my saved data" in Settings, deletes that record (disable()).
 *
 * Platform facts this file is built around (tested with fakes in tests; real devices are listed in docs/ALERTS.md):
 *   - iPhone and iPad: notifications and push exist only in an app added to the Home Screen (iOS 16.4 or later); in a Safari tab
 *     there is no Notification and no PushManager. So the guide asks to install first (needsInstall).
 *   - Both iOS and Android want the permission asked from a tap, so enable() is called straight from a button, and its first
 *     await is the permission request. Everything slow (the server key, the service worker) is prepared before the tap.
 *   - Android and desktop Chrome, Edge and Firefox can push from a normal tab or an installed app. */
import { getLang, DICTS } from "./i18n.js";
import { testText, alertText } from "./alerts.js";

export function detectPlatform(nav = globalThis.navigator, win = globalThis.window) {
  const ua = String((nav && nav.userAgent) || "");
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav && nav.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const standalone = !!(win && ((win.matchMedia && win.matchMedia("(display-mode: standalone)").matches) || (nav && nav.standalone === true)));
  return { os: ios ? "ios" : android ? "android" : "other", standalone };
}

/* What this browser can do. notifications: it can show them; push: it can also receive them with the app closed;
 * needsInstall: an iPhone or iPad browser tab, where neither works until the app is on the Home Screen. */
export function pushSupport(nav = globalThis.navigator, win = globalThis.window) {
  const p = detectPlatform(nav, win);
  const secure = !!win && (win.isSecureContext !== false);
  const notifications = secure && !!win && "Notification" in win && !!nav && "serviceWorker" in nav;
  const push = notifications && "PushManager" in win;
  return { ...p, notifications, push, needsInstall: p.os === "ios" && !p.standalone };
}

export function b64uToBytes(s) {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const sameBytes = (a, b) => !!a && !!b && a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === b[i]);

const ICON = "/brand/icon-192.png";
const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res(null), ms))]);

export function createAlerts({ store, nav = globalThis.navigator, win = globalThis.window, fetchFn = (...a) => globalThis.fetch(...a) } = {}) {
  const sup = pushSupport(nav, win);
  let prepared = null;

  const read = () => { try { return JSON.parse(store.get("push") || "null"); } catch { return null; } };
  const post = (path, body) => fetchFn(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  /* The server's public key and the service worker registration, fetched before the tap so nothing slow sits between the
   * permission prompt and subscribe(). Resolves { key: string|null, reg: ServiceWorkerRegistration|null }. */
  function prepare() {
    if (!prepared) {
      prepared = (async () => {
        let key = null, reg = null;
        if (sup.push) {
          try { const r = await fetchFn("/api/push/key", { cache: "no-store" }); if (r.ok) key = (await r.json()).publicKey || null; } catch { /* offline or not configured */ }
        }
        if (sup.notifications) { try { reg = await nav.serviceWorker.ready; } catch { /* no worker */ } }
        return { key, reg };
      })();
    }
    return prepared;
  }

  const api = {
    support: sup,
    prepare,
    permission: () => (sup.notifications ? win.Notification.permission : "unsupported"),
    /* "push" | "local" | "off" */
    mode() {
      if (store.get("alerts") !== "on" || api.permission() !== "granted") return "off";
      return read() ? "push" : "local";
    },
    saved: read,

    /* Call straight from a tap. Resolves { status }: "push" | "local" | "denied" | "dismissed" | "unsupported" | "error". For "local",
     * `why` says what is missing: "not_configured" (the server has no keys) or "no_push" (this browser cannot push) or "subscribe_failed". */
    async enable({ stateId, lang }) {
      if (!sup.notifications) return { status: "unsupported" };
      let perm = win.Notification.permission;
      if (perm === "default") perm = await win.Notification.requestPermission();   // the first await: still inside the tap
      if (perm !== "granted") return { status: perm === "denied" ? "denied" : "dismissed" };
      store.set("alerts", "on");
      const { key, reg } = await prepare();
      if (!sup.push || !reg) return { status: "local", why: "no_push" };
      if (!key) return { status: "local", why: "not_configured" };
      try {
        const want = b64uToBytes(key);
        let sub = await reg.pushManager.getSubscription();
        if (sub && !sameBytes(sub.options && sub.options.applicationServerKey, want)) { await sub.unsubscribe(); sub = null; }   // the server's key changed
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
        const prev = read();
        const res = await post("/api/push/subscribe", { subscription: sub.toJSON(), state: stateId || null, lang, prev: prev ? prev.s : null });
        if (!res.ok) return { status: "local", why: "subscribe_failed" };
        store.set("push", JSON.stringify({ e: sub.endpoint, s: stateId || null, l: lang }));
        return { status: "push" };
      } catch {
        return { status: "local", why: "subscribe_failed" };
      }
    },

    /* Turn alerts off here and on the server (the record is deleted). The browser's own permission stays; only the person can remove that.
     * It never waits long: clearing the person's saved data (Settings) calls this first, and must not hang if the network or the
     * service worker is not there. */
    async disable() {
      const rec = read();
      store.set("alerts", "off");
      store.remove("push");
      if (!rec) return;
      try { await withTimeout(post("/api/push/unsubscribe", { endpoint: rec.e, state: rec.s }), 3000); } catch { /* offline: the push service drops a dead address on its own */ }
      try {
        const reg = await withTimeout(nav.serviceWorker.ready, 1500);
        const sub = reg && await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
      } catch { /* nothing to undo */ }
    },

    /* On every start: keep the server's record in step with the state and language here, and re-subscribe if the browser lost the subscription. */
    async sync({ stateId, lang }) {
      if (api.mode() !== "push") return;
      const rec = read();
      if (rec && rec.s === (stateId || null) && rec.l === lang) {
        try { const { reg } = await prepare(); const sub = reg && await reg.pushManager.getSubscription(); if (sub && sub.endpoint === rec.e) return; } catch { return; }
      }
      await api.enable({ stateId, lang });
    },

    /* Show a notification from this page (through the service worker, which is the only way on Android and iOS). */
    async showLocal(content, lang = getLang()) {
      const { reg } = await prepare();
      if (!reg || api.permission() !== "granted") return false;
      await reg.showNotification(content.title, { body: content.body, tag: content.tag, icon: ICON, lang, data: { url: "/#/home?alert=1" } });
      return true;
    },

    /* "Send me a test alert": through the server when push is on (the whole path), otherwise from this page. */
    async test({ stateId, lang }) {
      const rec = read();
      if (rec) {
        try {
          const res = await post("/api/push/test", { endpoint: rec.e, state: rec.s });
          if (res.ok) return { status: "sent", via: "push" };
        } catch { /* fall through to a local test */ }
      }
      const ok = await api.showLocal(testText("test", lang, DICTS[lang], stateId), lang);
      return { status: ok ? "sent" : "failed", via: "local" };
    },
    async welcome({ stateId, lang }) { return api.showLocal(testText("welcome", lang, DICTS[lang], stateId), lang); },
    textFor: (alert, lang) => alertText(alert, lang, DICTS[lang]),
  };
  return api;
}
