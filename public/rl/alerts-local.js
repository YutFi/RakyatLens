/* Alerts while the app is open, for a device that has allowed notifications but has no push set up (the server has no keys
 * yet, or this browser cannot push). It checks the same three feeds as the Heads-up card every ten minutes while the app is
 * on screen, runs the same rules as the Worker (alerts.js), and shows a notification for each urgent thing it has not shown yet.
 * With push on, the Worker does this job and this file does nothing. A notification's tag is the alert's signature, so even if
 * both ever fire for the same thing, the device shows it once. */
import { evaluateAlerts, alertText } from "./alerts.js";
import { DICTS, getLang } from "./i18n.js";
import { todayMY, hourMY } from "./format.js";

const SEEN_KEY = "alerts.seen";
const EVERY_MS = 10 * 60 * 1000, KEEP_MS = 24 * 3600 * 1000;

export function startLocalAlerts({ store, data, alerts, doc = globalThis.document, now = () => Date.now() }) {
  const read = () => { try { return JSON.parse(store.get(SEEN_KEY) || "{}") || {}; } catch { return {}; } };
  const live = (r) => (r && r.status === "live" && r.value ? r.value : null);   // an old saved copy never raises an alert

  async function check() {
    if (alerts.mode() !== "local") return 0;
    const area = store.getArea();
    if (!area) return 0;
    const [w, f, wx] = await Promise.all([data.warnings(area.state), data.flood(area.state), data.weather(area.state)].map((p) => Promise.resolve(p).catch(() => null)));
    const list = evaluateAlerts({ stateId: area.state, warnings: live(w), flood: live(f), weather: live(wx), today: todayMY(), hour: hourMY() });
    const seen = read(), t0 = now();
    for (const k of Object.keys(seen)) if (t0 - seen[k] > KEEP_MS) delete seen[k];
    const lang = getLang();
    let shown = 0;
    for (const a of list.filter((x) => !seen[x.sig]).slice(0, 3)) {
      if (await alerts.showLocal(alertText(a, lang, DICTS[lang]), lang)) { seen[a.sig] = t0; shown += 1; }
    }
    store.set(SEEN_KEY, JSON.stringify(seen));
    return shown;
  }

  const tick = () => { if (!doc || doc.visibilityState === "visible") check().catch(() => {}); };
  if (doc) doc.addEventListener("visibilitychange", tick);
  const timer = setInterval(tick, EVERY_MS);
  const first = setTimeout(tick, 4000);
  return { check, stop() { clearInterval(timer); clearTimeout(first); if (doc) doc.removeEventListener("visibilitychange", tick); } };
}
