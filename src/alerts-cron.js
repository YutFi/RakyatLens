/* The alert job: runs from the Worker's cron trigger (wrangler.jsonc "triggers", every minute) and pushes a notification to the
 * devices of a state when something urgent starts there.
 *
 *   every 10th minute  DETECT   read the same feeds as the Heads-up card (JPS river gauges from KV, MetMalaysia warnings,
 *                               Open-Meteo for each state that has a device), run the shared rules (public/rl/alerts.js),
 *                               and queue a job for every alert that is new for a state.
 *   every minute       SEND     take the queue and send to the next few devices. A job that is not finished carries on next minute.
 *
 * Why the queue: the free plan gives a cron run 10 ms of CPU and 50 subrequests. Encrypting a message is a few milliseconds
 * of CPU for a handful of devices, so a run sends to at most SEND_BATCH devices and the rest follow a minute later.
 * (On the paid plan raise PUSH_BATCH; nothing else changes.) A run that is cut off before it saves the queue sends the same
 * devices again next minute: that is harmless, because a notification's tag is the alert, so the phone shows it once. An alert is "new" once: it is remembered under alerts:seen, and
 * only forgotten six hours after it was last seen, so a gauge or a rain chance hovering on a threshold does not alert again
 * and again.
 *
 * KV use: one read of push:q a minute, one list and a few reads/writes every 10 minutes, one write per new alert. Well inside
 * the free 100,000 reads and 1,000 writes a day. */
import { evaluateAlerts, alertText } from "../public/rl/alerts.js";
import { deriveFlood, deriveWarnings } from "../public/rl/glance.js";
import { deriveWeather } from "../public/rl/weather.js";
import { stateById } from "../public/rl/areas.js";
import { todayMY, hourMY } from "../public/rl/format.js";
import { DICTS, listSubs, loadVapid, messageFor, sendPush } from "./push.js";

const WARNINGS_URL = "https://api.data.gov.my/weather/warning/?limit=40";
const FLOOD_MAX_AGE_MS = 90 * 60000;        // a river reading older than this is not acted on
const COOLDOWN_MS = 6 * 3600 * 1000;        // an alert is forgotten this long after it was last seen
const REFRESH_MS = 3600 * 1000;             // "last seen" is rewritten at most this often (KV writes are limited)
const MAX_PER_STATE = 2;                    // at most this many notifications per state per check
const MAX_JOBS = 40;
const DETECT_MINUTE = 3;                    // minute of the hour % 10: after the hazard collector's 10-minute run
const SEND_BATCH = 6;                       // devices per run (about 0.7 ms of CPU each on the 10 ms free budget)
const SEND_BATCH_DETECT = 3;                // a run that also reads the feeds has less CPU left for sending

async function kvJson(env, key, fallback) {
  try { const v = await env.RAKYATLENS_DATA.get(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}

async function getJson(fetchFn, url, init) {
  try { const r = await fetchFn(url, init); return r.ok ? await r.json() : null; } catch { return null; }
}

/* The three feeds, for the states that have at least one device. Each is null when it could not be read: that adds no alert
 * (and never an all-clear: nothing is stored as "seen" for a feed that failed). */
export async function readFeeds(env, stateIds, { fetchFn = fetch, nowMs = Date.now() } = {}) {
  const flood = await kvJson(env, "flood", null);
  const floodOk = flood && Number.isFinite(Date.parse(flood.updated)) && nowMs - Date.parse(flood.updated) <= FLOOD_MAX_AGE_MS ? flood : null;
  const rows = await getJson(fetchFn, WARNINGS_URL, { headers: { accept: "application/json" }, cf: { cacheTtl: 120, cacheEverything: true } });
  const st = stateIds.map((id) => stateById(id)).filter(Boolean);
  const wx = new Map();
  if (st.length) {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + st.map((s) => s.lat).join(",") + "&longitude=" + st.map((s) => s.lon).join(",") +
      "&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=1&timezone=Asia%2FKuala_Lumpur";
    const j = await getJson(fetchFn, url, { cf: { cacheTtl: 300, cacheEverything: true } });
    const list = Array.isArray(j) ? j : j ? [j] : [];
    st.forEach((s, i) => { const v = list[i] ? deriveWeather(list[i]) : null; if (v) wx.set(s.id, v); });
  }
  return { flood: floodOk, rows, wx };
}

/* DETECT: returns { jobs: [...new jobs], seen: updated map, dirty } for the states that have devices. Pure given the feeds. */
export function detect({ stateIds, feeds, seen, nowMs }) {
  const today = todayMY(new Date(nowMs)), hour = hourMY(new Date(nowMs));
  const next = JSON.parse(JSON.stringify(seen || {}));
  const jobs = [];
  let dirty = false;
  for (const id of stateIds) {
    const mine = next[id] || (next[id] = {});
    // forget alerts that have been quiet for six hours
    for (const sig of Object.keys(mine)) if (nowMs - mine[sig] > COOLDOWN_MS) { delete mine[sig]; dirty = true; }
    const flood = feeds.flood ? deriveFlood(feeds.flood, id) : null;
    const warnings = feeds.rows ? deriveWarnings(feeds.rows, id, nowMs) : null;
    const alerts = evaluateAlerts({ stateId: id, warnings, flood, weather: feeds.wx.get(id) || null, today, hour });
    const fresh = [];
    for (const a of alerts) {
      if (mine[a.sig] === undefined) { fresh.push(a); mine[a.sig] = nowMs; dirty = true; }
      else if (nowMs - mine[a.sig] > REFRESH_MS) { mine[a.sig] = nowMs; dirty = true; }
    }
    for (const a of fresh.slice(0, MAX_PER_STATE)) {
      const texts = {};
      for (const lang of ["en", "ms"]) texts[lang] = messageFor(alertText(a, lang, DICTS[lang]), lang);
      jobs.push({ id: id + "|" + a.sig, state: id, texts, last: "" });
    }
    if (!Object.keys(mine).length) delete next[id];
  }
  return { jobs, seen: next, dirty };
}

/* SEND: work through the queue, at most `budget` devices in this run. Returns { queue, sent, failed, removed }. */
export async function drain(env, queue, { budget = SEND_BATCH, fetchFn = fetch, nowMs = Date.now() } = {}) {
  const out = { queue: [], sent: 0, failed: 0, removed: 0 };
  let left = budget;
  for (const job of queue) {
    if (left <= 0) { out.queue.push(job); continue; }
    const subs = (await listSubs(env, job.state)).filter((s) => s.key > job.last || !job.last);
    const batch = subs.slice(0, left);
    for (const { key, sub } of batch) {
      const lang = sub.l === "ms" ? "ms" : "en";
      try {
        const r = await sendPush(env, sub, job.texts[lang], { fetchFn, nowMs });
        if (r.gone) { await env.RAKYATLENS_DATA.delete(key); out.removed++; }
        else if (r.status >= 200 && r.status < 300) out.sent++;
        else { out.failed++; console.log("push failed", r.status, key); }
      } catch (e) { out.failed++; console.log("push error", String(e && e.message || e), key); }
      job.last = key;
    }
    left -= batch.length;
    if (subs.length > batch.length) out.queue.push(job);   // more devices to go: carry on next run
  }
  return out;
}

/* The cron entry. `scheduledTime` is the run's time in ms (event.scheduledTime). Returns a small report (also logged). */
export async function runScheduled(env, scheduledTime = Date.now(), { fetchFn = fetch, forceDetect = false } = {}) {
  if (!loadVapid(env)) return { skipped: "no_keys" };
  const nowMs = scheduledTime;
  const report = { detected: false, queued: 0, sent: 0, failed: 0, removed: 0 };
  let queue = await kvJson(env, "push:q", []);
  if (!Array.isArray(queue)) queue = [];
  let changed = false;

  const minute = new Date(nowMs).getUTCMinutes();
  if (forceDetect || minute % 10 === DETECT_MINUTE) {
    report.detected = true;
    const subs = await listSubs(env);
    const stateIds = [...new Set(subs.map((s) => s.state))];
    if (stateIds.length) {
      const feeds = await readFeeds(env, stateIds, { fetchFn, nowMs });
      const seen = await kvJson(env, "alerts:seen", {});
      const d = detect({ stateIds, feeds, seen, nowMs });
      if (d.dirty) await env.RAKYATLENS_DATA.put("alerts:seen", JSON.stringify(d.seen));
      const known = new Set(queue.map((j) => j.id));
      for (const j of d.jobs) if (!known.has(j.id) && queue.length < MAX_JOBS) { queue.push(j); report.queued++; changed = true; }
    }
  }

  if (queue.length) {
    // PUSH_BATCH raises the number of devices per run on a paid plan (more CPU per run)
    const batch = Number(env.PUSH_BATCH) || (report.detected ? SEND_BATCH_DETECT : SEND_BATCH);
    const r = await drain(env, queue, { budget: batch, fetchFn, nowMs });
    report.sent = r.sent; report.failed = r.failed; report.removed = r.removed;
    queue = r.queue; changed = true;
  }
  if (changed) await env.RAKYATLENS_DATA.put("push:q", JSON.stringify(queue));
  if (report.queued || report.sent || report.failed || report.removed) console.log("alerts", JSON.stringify(report));
  return report;
}

