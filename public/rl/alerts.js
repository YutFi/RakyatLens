/* Alerts: which readings are urgent enough to send a notification, and the words of that notification.
 *
 * Pure (no DOM, no network, no clock of its own), shared by three callers so they can never disagree:
 *   - the Worker's cron (src/alerts-cron.js) builds the text it pushes while the app is closed,
 *   - the page (alerts-local.js) shows the same alert while the app is open and no push is set up,
 *   - tests.
 * The rules are the ones that colour the Heads-up card (views/home-glance.js headsUpCard / weatherAlert):
 *   red  = a river gauge at Danger in the state, or rain falling / very likely today, or a thunderstorm;
 *   plus   an official MetMalaysia land warning that names the state (the card glows for these).
 * Air quality never turns the card red, so it is not an alert here.
 *
 * Input is the DERIVED value of each feed (deriveWarnings, deriveFlood, deriveWeather), so the page and the Worker
 * run the very same code on the same shapes. A feed that could not be read is passed as null and adds nothing: a
 * missing feed is never an alert and never an all-clear.
 *
 * Wording: every title and body says what it is about, and reuses the Heads-up card's own sentences (the gl_ keys),
 * so a notification and the card it points to say the same thing. */
import { stateById } from "./areas.js";
import { rainAdvice } from "./glance.js";
import { describeCode } from "./weather.js";
import { fmtUpdated } from "./format.js";

const RAIN_NOW = ["wx_drizzle", "wx_rain_word", "wx_storm"];
const QUIET_FROM = 22, QUIET_TO = 6;   // Malaysia hours: a "rain is likely" alert waits until morning; floods, storms and official warnings never wait
const PRIORITY = { flood: 0, storm: 1, warning: 2, rain: 3 };

/* A short stable hash for a signature, so a long warning text becomes a short key. */
function hash(s) {
  let h1 = 5381, h2 = 52711;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = (h1 * 33) ^ c; h2 = (h2 * 33) ^ c; }
  return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36)).slice(0, 10);
}

/* The urgent things for one state right now, most urgent first. Each has a `sig` (what makes it "the same alert"):
 * a flood stays one alert until it clears; a storm, rain and each official warning are one alert per day or per warning.
 *   { stateId, warnings, flood, weather, today, hour } -> [{ kind, sig, stateId, ...facts }] */
export function evaluateAlerts({ stateId, warnings = null, flood = null, weather = null, today = "", hour = 12 } = {}) {
  const st = stateById(stateId);
  if (!st) return [];
  const out = [];

  if (flood && flood.scope === "state" && flood.danger > 0) {
    const worst = flood.worst && flood.worst[0] ? flood.worst[0] : null;
    out.push({
      kind: "flood", sig: "flood:" + st.id, stateId: st.id, danger: flood.danger,
      station: worst ? worst.station : "", river: worst ? worst.river : "", district: worst ? worst.district : "",
    });
  }

  if (weather && typeof weather.code === "number") {
    const advice = rainAdvice(weather);
    if (advice && advice.key === "gl_wx_storm") out.push({ kind: "storm", sig: "storm:" + st.id + ":" + today, stateId: st.id });
    else {
      const rainNow = RAIN_NOW.includes(describeCode(weather.code).key);
      const quiet = hour >= QUIET_FROM || hour < QUIET_TO;
      if ((rainNow || (advice && advice.level === "high")) && !quiet) out.push({ kind: "rain", sig: "rain:" + st.id + ":" + today, stateId: st.id, now: rainNow });
    }
  }

  if (warnings && Array.isArray(warnings.items)) {
    for (const w of warnings.items.slice(0, 3)) {
      out.push({
        kind: "warning", sig: "warn:" + st.id + ":" + hash(w.title_en + "|" + w.until + "|" + String(w.text_en).slice(0, 80)), stateId: st.id,
        wkind: w.kind, title_en: w.title_en, title_bm: w.title_bm || w.title_en, until: w.until,
      });
    }
  }
  return out.sort((a, b) => PRIORITY[a.kind] - PRIORITY[b.kind]);
}

/* ---------- Words ---------- */

const fill = (s, p) => (p ? s.replace(/\{(\w+)\}/g, (m, k) => (p[k] !== undefined ? String(p[k]) : m)) : s);
const make = (dict) => (key, p) => { const s = dict[key]; return s === undefined ? "[" + key + "]" : fill(s, p); };

/* One alert -> { title, body, tag, kind }. `dict` is the dictionary of the language (the page's DICTS[lang], or the Worker's
 * glance + alerts dictionaries); `lang` is "en" or "ms". The tag is the signature: a second notification with the same tag
 * replaces the first, so a push and a local alert for the same thing never show twice. */
export function alertText(alert, lang, dict) {
  const t = make(dict), st = stateById(alert.stateId), place = st ? st.name : "Malaysia";
  let title, body;
  if (alert.kind === "flood") {
    title = t("al_t_flood", { place });
    const head = t("gl_flood_head", { place, parts: t("gl_flood_p_danger", { n: alert.danger }) });
    const worst = alert.station ? " " + t("gl_flood_worst", { station: alert.station, river: alert.river, district: alert.district, level: t("gl_lvl_danger") }) : "";
    body = head + worst + " " + t("al_flood_so") + " " + t("al_open");
  } else if (alert.kind === "storm") {
    title = t("al_t_storm", { place });
    body = t("gl_wx_storm") + " " + t("al_open");
  } else if (alert.kind === "rain") {
    title = t("al_t_rain", { place });
    body = t(alert.now ? "gl_wx_now_rain" : "gl_wx_rain_high") + " " + t("al_open");
  } else if (alert.kind === "warning") {
    const name = lang === "ms" ? alert.title_bm : alert.title_en;
    title = t("al_t_warning", { title: name, place });
    body = t("al_b_warning", { until: fmtUpdated(alert.until, lang), so: t("gl_warn_" + alert.wkind) }) + " " + t("al_open");
  } else {
    title = t("al_t_generic", { place });
    body = t("al_open");
  }
  return { title, body, tag: alert.sig, kind: alert.kind };
}

/* The test and the welcome notification: they say they are a test or a welcome, and what real alerts will cover. */
export function testText(kind, lang, dict, stateId) {
  const t = make(dict), st = stateById(stateId), place = st ? st.name : t("al_place_none");
  if (kind === "welcome") return { title: t("al_t_welcome", { place }), body: t("al_b_welcome", { place }), tag: "rl-welcome", kind: "welcome" };
  return { title: t("al_t_test"), body: t("al_b_test", { place }), tag: "rl-test", kind: "test" };
}
