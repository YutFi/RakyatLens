/* Hash routes: #/home  #/living  #/grocery  #/calculations  #/settings, plus an optional query: #/living?topic=fuel&q=petrol.
 * A hash router needs no server rules, so the app works from any static host and the Worker never has to know
 * the routes. Unknown or empty hashes go to Home. Older links still work: #/discover is the Calculations screen, and the
 * calculators and grocery prices that used to sit on Living open their new screens (see parseHash). */
export const ROUTES = ["home", "living", "grocery", "calculations", "settings"];
const OLD_NAMES = { discover: "calculations" };

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  let name = path.split("/")[0].toLowerCase();
  const legacyDiscover = name === "discover";   // the old Discover screen, whose cards are now on Living
  name = OLD_NAMES[name] || name;
  const params = {};
  if (query) {
    for (const [k, v] of new URLSearchParams(query)) params[k] = v.slice(0, 200);
  }
  if (name === "living" && params.calc) name = "calculations";          // the calculators moved to Calculations
  if (name === "living" && params.topic === "groceries") name = "grocery";  // grocery prices moved to Grocery
  // "Malaysia in numbers" moved from Calculations to Living: old #/discover?topic=… and #/calculations?topic=… links land there.
  if (name === "calculations" && !params.calc && (legacyDiscover || params.topic || params.states || params.dstate)) return { name: "living", params };
  // The petrol card lives on Home (SW v109). Old #/living?topic=fuel links land on Home.
  if (name === "living" && params.topic === "fuel") return { name: "home", params: {} };
  return { name: ROUTES.includes(name) ? name : "home", params };
}

export function buildHash(name, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();
  return "#/" + name + (qs ? "?" + qs : "");
}
