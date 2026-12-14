/* Hash routes: #/home  #/living  #/discover  #/settings, plus an optional query: #/living?topic=fuel&q=petrol.
 * A hash router needs no server rules, so the app works from any static host and the Worker never has to know
 * the routes. Unknown or empty hashes go to Home. */
export const ROUTES = ["home", "living", "discover", "settings"];

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const name = path.split("/")[0].toLowerCase();
  const params = {};
  if (query) {
    for (const [k, v] of new URLSearchParams(query)) params[k] = v.slice(0, 200);
  }
  // The petrol card lives on Home (SW v109). Old #/living?topic=fuel links land on Home.
  if (name === "living" && params.topic === "fuel") return { name: "home", params: {} };
  return { name: ROUTES.includes(name) ? name : "home", params };
}

export function buildHash(name, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();
  return "#/" + name + (qs ? "?" + qs : "");
}
