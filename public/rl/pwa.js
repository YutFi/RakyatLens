/* Install and update glue for the service worker (public/sw.js). Plain module, no framework.
 *
 * State, read through pwa.state() and watched with pwa.on(fn):
 *   updateReady   a newer version is installed and waiting; nothing changes until the person taps "Update"
 *   offlineReady  a service worker controls this page, so the app shell opens without a network
 *   canInstall    the browser offered an install prompt (Chrome, Edge, Android); pwa.install() shows it
 *   iosHint       iPhone or iPad Safari, not yet installed: Safari has no prompt, so Settings shows the steps
 *   standalone    already running as an installed app
 *
 * The update flow: the new worker installs in the background and waits. applyUpdate() asks it to take over
 * ("skip-waiting"), and the page reloads once when control changes, so the person is never switched mid-task. */

const CHECK_EVERY_MS = 30 * 60 * 1000;   // at most one update check per half hour while the app is used

export function createPwa({ nav = globalThis.navigator, win = globalThis.window, doc = globalThis.document, now = () => Date.now() } = {}) {
  const subs = [];
  const st = { updateReady: false, offlineReady: false, canInstall: false, iosHint: false, standalone: false, supported: false };
  let reg = null, waiting = null, wanted = false, reloaded = false, deferred = null, lastCheck = -Infinity;
  const emit = () => subs.forEach((fn) => { try { fn({ ...st }); } catch { /* a bad listener must not break the others */ } });

  const standalone = () => !!(win && ((win.matchMedia && win.matchMedia("(display-mode: standalone)").matches) || (nav && nav.standalone === true)));
  const ua = String((nav && nav.userAgent) || "");
  const isIos = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav && nav.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Android/.test(ua);
  st.standalone = standalone();
  st.iosHint = isIos && isSafari && !st.standalone;

  function track(w) {
    if (!w) return;
    w.addEventListener("statechange", () => {
      // "installed" while a worker already controls the page means this is an update, not the first install.
      if (w.state === "installed" && nav.serviceWorker.controller) { waiting = w; st.updateReady = true; emit(); }
    });
  }

  function start(url = "/sw.js") {
    const sw = nav && nav.serviceWorker;
    const secure = win && (win.location.protocol === "https:" || win.location.hostname === "localhost");
    if (!sw || !secure) return Promise.resolve(null);
    st.supported = true;
    st.offlineReady = !!sw.controller;
    sw.addEventListener("controllerchange", () => {
      // The first worker claiming a new visit is not an update (st.offlineReady only); reload only after the person asked.
      if (wanted && !reloaded) { reloaded = true; win.location.reload(); }
      else if (!st.offlineReady) { st.offlineReady = true; emit(); }
    });
    return sw.register(url).then((r) => {
      reg = r;
      if (r.waiting && sw.controller) { waiting = r.waiting; st.updateReady = true; }
      r.addEventListener("updatefound", () => track(r.installing));
      if (r.active && !st.offlineReady && sw.controller) st.offlineReady = true;
      emit();
      if (doc) doc.addEventListener("visibilitychange", () => { if (doc.visibilityState === "visible") check(); });
      return r;
    }).catch(() => null);   // the app works without it, just not offline
  }

  function check() {
    if (!reg || now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = now();
    reg.update().catch(() => { /* offline: try again later */ });
  }

  function applyUpdate() {
    if (!waiting) return false;
    wanted = true;
    waiting.postMessage("skip-waiting");
    return true;
  }
  function dismissUpdate() { st.updateReady = false; emit(); }

  if (win && win.addEventListener) {
    win.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; st.canInstall = true; emit(); });
    win.addEventListener("appinstalled", () => { deferred = null; st.canInstall = false; st.standalone = true; st.iosHint = false; emit(); });
  }

  return {
    start, check, applyUpdate, dismissUpdate,
    state: () => ({ ...st }),
    on: (fn) => { subs.push(fn); },
    async install() {
      if (!deferred) return "unavailable";
      const e = deferred; deferred = null; st.canInstall = false; emit();
      try { await e.prompt(); const r = await e.userChoice; return r && r.outcome === "accepted" ? "accepted" : "dismissed"; } catch { return "unavailable"; }
    },
  };
}
