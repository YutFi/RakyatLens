/* Automatic state: the device's position becomes the name of a Malaysian state, on this device only.
 *
 * What happens to the position:
 *  - It is read once, when the person taps "Allow location" in the pop-up (locate-prompt.js).
 *  - It is turned into a state id here, in the browser, with no network call and no third-party service.
 *  - The position is then dropped. Only the state id is kept, in localStorage (store.setArea), like the manual picker.
 *
 * How the state is found: the nearest known town (the capital of each state in areas.js, plus the busiest towns below).
 * This is a nearest-town rule, not a boundary map, so a place near a state line can land in the neighbouring state.
 * The person can always change it in Settings. Points outside Malaysia's box, and the Singapore island, are not matched.
 *
 * Pure parts (stateFromPoint, distanceKm) are unit-tested in tests/rl_locate.test.mjs. locateOnce takes the geolocation
 * object as an argument, so the tests can pass a fake one. */
import { STATES } from "./areas.js";

/* Extra towns that stop busy places landing in the wrong state (Petaling Jaya is Selangor, not Kuala Lumpur).
 * Coordinates are rounded to about 1 km. Each state's capital is already in STATES, so it is not repeated here. */
const EXTRA_TOWNS = [
  ["selangor", 3.1073, 101.6067], ["selangor", 3.0449, 101.4455], ["selangor", 2.9927, 101.7909], ["selangor", 2.689, 101.741],
  ["selangor", 3.3211, 101.5772], ["selangor", 3.0438, 101.58],
  ["negeri-sembilan", 2.8186, 101.7989], ["negeri-sembilan", 2.5225, 101.7966],
  ["melaka", 2.38, 102.2],
  ["johor", 2.0442, 102.5689], ["johor", 1.8548, 102.9325], ["johor", 2.0289, 103.3192], ["johor", 1.6578, 103.5989],
  ["johor", 2.5148, 102.8158], ["johor", 1.4874, 103.3886], ["johor", 1.46, 103.9],
  ["kedah", 5.647, 100.487], ["kedah", 5.365, 100.56],
  ["pulau-pinang", 5.3635, 100.465],
  ["perak", 4.85, 100.7333], ["perak", 4.023, 101.02], ["perak", 4.77, 100.94], ["perak", 4.19, 101.26], ["perak", 4.23, 100.63],
  ["pahang", 3.45, 102.4167], ["pahang", 3.5203, 101.9081], ["pahang", 4.47, 101.38], ["pahang", 3.938, 102.362], ["pahang", 3.4869, 103.3908],
  ["terengganu", 4.23, 103.42], ["terengganu", 4.76, 103.42],
  ["kelantan", 5.81, 102.15], ["kelantan", 6.0458, 102.1386],
  ["sabah", 5.8402, 118.1179], ["sabah", 4.2448, 117.8912], ["sabah", 5.025, 118.33],
  ["sarawak", 4.3993, 113.9911], ["sarawak", 2.2871, 111.8305], ["sarawak", 3.1667, 113.0333],
];

export const ANCHORS = [
  ...STATES.map((s) => ({ state: s.id, lat: s.lat, lon: s.lon })),
  ...EXTRA_TOWNS.map(([state, lat, lon]) => ({ state, lat, lon })),
];

/* A box around Malaysia (Peninsular, Sabah, Sarawak, Labuan). Anything outside it is not matched. */
const MALAYSIA = { minLat: 0.8, maxLat: 7.6, minLon: 99.5, maxLon: 119.5 };
/* Singapore is inside that box and nearest to Johor Bahru. It is not a Malaysian state, so it is not matched.
 * The box stops short of Pasir Gudang and Johor Bahru, which are in Johor. */
const SINGAPORE = { minLat: 1.16, maxLat: 1.44, minLon: 103.6, maxLon: 104.05 };

const EARTH_KM = 6371;
const RAD = Math.PI / 180;

/* Great-circle distance in km (haversine). Good to well under 1% at the scale of Malaysia. */
export function distanceKm(lat1, lon1, lat2, lon2) {
  const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

const inside = (box, lat, lon) => lat >= box.minLat && lat <= box.maxLat && lon >= box.minLon && lon <= box.maxLon;

/* Pure: a state id for a position, or null when the position is not in Malaysia (or cannot be read). */
export function stateFromPoint(lat, lon, anchors = ANCHORS) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (!inside(MALAYSIA, lat, lon) || inside(SINGAPORE, lat, lon)) return null;
  let best = null, bestKm = Infinity;
  for (const a of anchors) {
    const d = distanceKm(lat, lon, a.lat, a.lon);
    if (d < bestKm) { best = a; bestKm = d; }
  }
  return best ? best.state : null;
}

/* Browser permission state for geolocation: "granted" | "prompt" | "denied", or null when the browser cannot say. */
export async function permissionState(nav = globalThis.navigator) {
  try {
    const p = await nav.permissions.query({ name: "geolocation" });
    return p.state;
  } catch { return null; }
}

const CODE_TO_STATUS = { 1: "denied", 2: "unavailable", 3: "timeout" };

/* Asks the device once. Resolves to one of:
 *   { status: "ok", state, district }  the state id, and the nearest district if pickDistrict is given (or null)
 *   { status: "denied" }           the person (or the browser) said no
 *   { status: "outside" }          a position, but not in Malaysia
 *   { status: "timeout" | "unavailable" | "unsupported" }
 * The position is used only to compute the state and is not returned, stored or sent. */
export function locateOnce(geo = globalThis.navigator && globalThis.navigator.geolocation, { timeoutMs = 12000, anchors, pickDistrict } = {}) {
  return new Promise((resolve) => {
    if (!geo || typeof geo.getCurrentPosition !== "function") { resolve({ status: "unsupported" }); return; }
    let settled = false;
    const finish = (result) => { if (!settled) { settled = true; clearTimeout(guard); resolve(result); } };
    // Safety net: if the browser never calls back, the pop-up still moves on.
    const guard = setTimeout(() => finish({ status: "timeout" }), timeoutMs + 3000);
    try {
      geo.getCurrentPosition(
        (pos) => {
          const c = (pos && pos.coords) || {};
          const state = stateFromPoint(c.latitude, c.longitude, anchors);
          if (!state) { finish({ status: "outside" }); return; }
          const district = pickDistrict ? pickDistrict(c.latitude, c.longitude, state) : null;
          finish({ status: "ok", state, district });
        },
        (err) => finish({ status: CODE_TO_STATUS[err && err.code] || "unavailable" }),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 10 * 60 * 1000 },
      );
    } catch {
      finish({ status: "unavailable" });
    }
  });
}
