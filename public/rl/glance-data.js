/* Data for the Heads-up strip on Home: official weather warnings, river gauges, air quality.
 * These change by the hour, so they are different from the dated figures in data.js:
 *   - no saved copy is ever shown (an old warning or an old "all clear" could mislead), so a failed request is simply
 *     "unavailable";
 *   - freshness is judged in minutes on the time the feed was written: up to 2 hours "live", up to 6 hours
 *     "historical" (and labelled), older than that is not shown.
 * Every result has the same shape as the rest of the data layer: { id, value, status, reason, meta }. */
import { deriveWarnings, deriveFlood, deriveAir, deriveAirStates, ageMinutes } from "./glance.js";
import { stateById } from "./areas.js";

export const WARNINGS_URL = "https://api.data.gov.my/weather/warning/?limit=40";
const LIVE_MIN = 120, STALE_MIN = 360;

export function glanceApi({ loadUrl, now, meta, unavailable }) {
  /* A feed written at `updatedMs`: live, historical, or too old to show. */
  function judged(id, value, updatedMs) {
    const age = ageMinutes(updatedMs, now().getTime());
    const iso = new Date(updatedMs).toISOString();
    if (age > STALE_MIN) return unavailable(id, "too_old", { updated: iso });
    return { id, value, status: age <= LIVE_MIN ? "live" : "historical", reason: null, meta: meta(id, { observed: iso.slice(0, 10), updated: iso }) };
  }

  return {
    /* Warnings in force right now that mention the state (all land warnings when no state is chosen). */
    async warnings(stateId) {
      const res = await loadUrl(WARNINGS_URL);
      if (!res.ok) return unavailable("warnings", res.reason);
      const nowMs = now().getTime();
      const value = deriveWarnings(res.json, stateById(stateId) ? stateId : null, nowMs);
      if (!value) return unavailable("warnings", "bad_data");
      return { id: "warnings", value, status: "live", reason: null, meta: meta("warnings", { observed: new Date(nowMs).toISOString().slice(0, 10), updated: new Date(nowMs).toISOString() }) };
    },

    async flood(stateId) {
      const res = await loadUrl("/api/flood");
      if (!res.ok) return unavailable("flood", res.reason);
      const value = deriveFlood(res.json, stateById(stateId) ? stateId : null);
      return value ? judged("flood", value, value.updatedMs) : unavailable("flood", "bad_data");
    },

    /* Discover's environment card: the worst reading of each state, from the same feed as the air line on Home. */
    async airStates() {
      const res = await loadUrl("/api/aqi");
      if (!res.ok) return unavailable("aqi", res.reason);
      const value = deriveAirStates(res.json);
      return value ? judged("aqi", value, value.updatedMs) : unavailable("aqi", "bad_data");
    },

    async air(stateId) {
      const res = await loadUrl("/api/aqi");
      if (!res.ok) return unavailable("aqi", res.reason);
      const value = deriveAir(res.json, stateById(stateId) ? stateId : null);
      return value ? judged("aqi", value, value.updatedMs) : unavailable("aqi", "bad_data");
    },
  };
}
