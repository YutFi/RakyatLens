/* Which district is the device in, or the nearest one. Offline, in the browser, no network call.
 *
 * Input: the centre points on each district row of geo.json (tools/district_centres.py: boundary centroid, else seat town). Only the centre of each district is used, so this is a nearest-centre rule,
 * not a boundary test: a point near a district edge can be given the neighbouring district. The result says how far
 * away the centre is, so the screen can say "near" when the person is not inside a district.
 *
 * Pure: nothing is stored or sent. The position is used to compute the answer and then dropped (see locate.js). */
import { distanceKm } from "./locate.js";
import { stateById } from "./areas.js";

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

/* Picker used by locate.js after a state is found: the nearest district centre inside that state, or across all
 * districts when the state has none in the list (federal territories have none in geo.json). Returns null for an empty list. */
export function districtPickerFor(centres) {
  if (!Array.isArray(centres) || !centres.length) return null;
  return (lat, lon, stateId) => {
    const st = stateById(stateId);
    const within = st ? centres.filter((c) => c.s === st.geo) : [];
    return nearestDistrict(lat, lon, within.length ? within : centres);
  };
}

/* The centre points, from the district rows of geo.json (tools/district_centres.py adds lat and lon to each row, and
 * "more" for extra towns of the same district). Returns [{ s, n, lat, lon }], one entry per point, or [] when none do
 * (the screen then shows the state only). */
export function centresFromGeo(geo) {
  const list = geo && geo.district && Array.isArray(geo.district.list) ? geo.district.list : [];
  const points = [];
  for (const d of list) {
    if (!d || typeof d.n !== "string" || !Number.isFinite(d.lat) || !Number.isFinite(d.lon)) continue;
    points.push({ s: d.s, n: d.n, lat: d.lat, lon: d.lon });
    for (const p of Array.isArray(d.more) ? d.more : []) {
      if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) points.push({ s: d.s, n: d.n, lat: p[0], lon: p[1] });
    }
  }
  return points;
}
