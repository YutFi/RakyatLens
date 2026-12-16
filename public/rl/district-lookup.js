/* Which district is the device in, or the nearest one. Offline, in the browser, no network call.
 *
 * Input: the centre points in public/rl/district-centres.json (built by tools/build_district_centres.py from the
 * official district boundaries). Only the centre of each district is used, so this is a nearest-centre rule,
 * not a boundary test: a point near a district edge can be given the neighbouring district. The result says how far
 * away the centre is, so the screen can say "near" when the person is not inside a district.
 *
 * Pure: nothing is stored or sent. The position is used to compute the answer and then dropped (see locate.js). */
import { distanceKm } from "./locate.js";

/* Nearest district centre to a position. Returns { s, n, km } or null when the position or the list is missing. */
export function nearestDistrict(lat, lon, centres) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Array.isArray(centres) || !centres.length) return null;
  let best = null, bestKm = Infinity;
  for (const c of centres) {
    if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    const d = distanceKm(lat, lon, c.lat, c.lon);
    if (d < bestKm) { best = c; bestKm = d; }
  }
  return best ? { s: best.s, n: best.n, km: Math.round(bestKm * 10) / 10 } : null;
}

/* Loads the centre list once. Resolves to an array, or null when the file is not there yet (the screen then shows
 * the state only, as it does today). */
let cache = null;
export async function loadCentres(fetchFn = globalThis.fetch) {
  if (cache) return cache;
  try {
    const res = await fetchFn("/rl/district-centres.json", { cache: "force-cache" });
    if (!res.ok) return null;
    const json = await res.json();
    cache = Array.isArray(json.districts) ? json.districts : null;
    return cache;
  } catch { return null; }
}
