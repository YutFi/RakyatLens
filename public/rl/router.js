/* Hash routes: #/home  #/discover  #/grocery  #/calculations  #/settings, plus an optional query: #/discover?topic=gdp.
 * A hash router needs no server rules, so the app works from any static host and the Worker never has to know
 * the routes. Unknown or empty hashes go to Home. Older links still work: the Living screen is gone, so #/living links
 * open the screen that now holds the same thing (parseHash). */
export const ROUTES = ["home", "discover", "news", "grocery", "calculations", "settings"];

export function parseHash(hash) {
  const raw = String(hash || "").replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  let name = path.split("/")[0].toLowerCase();
  const params = {};
  if (query) {
    for (const [k, v] of new URLSearchParams(query)) params[k] = v.slice(0, 200);
  }
  // Living was removed. Its calculators are on Calculations, its grocery prices on Grocery, its petrol card on Home,
  // and its inflation and household income cards on Discover.
  if (name === "living") {
    if (params.calc) name = "calculations";
    else if (params.topic === "groceries") name = "grocery";
    else if (params.topic === "fuel") return { name: "home", params: {} };
    else if (params.topic) name = "discover";
    else name = "home";
  }
  // "Malaysia in numbers" moved to Discover: an old #/calculations?topic=… or ?states=… link lands there.
  if (name === "calculations" && !params.calc && (params.topic || params.states || params.dstate)) name = "discover";
  return { name: ROUTES.includes(name) ? name : "home", params };
}

export function buildHash(name, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();
  return "#/" + name + (qs ? "?" + qs : "");
}
