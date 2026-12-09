/* Data for the Discover screen. Built on the same helper kit as data.js (one request per file, freshness rules,
 * saved copy only when the network fails), so every figure here comes back as { id, value, status, reason, meta }. */
import { stateById } from "./areas.js";
import { derivePopulation, deriveStates, deriveDistrictRows, deriveGdp, deriveLabour, deriveTourism, deriveVehicles } from "./discover.js";

export function discoverApi({ dated, unavailable }) {
  const a = {
    population: () => dated("population", "d.population", derivePopulation, (v) => v.date, (j) => j.generated),
    states: () => dated("states", "d.states", deriveStates, (v) => v.year + "-01-01", (j) => j.generated),
    gdp: () => dated("gdp", "d.gdp", deriveGdp, (v) => v.date, (j) => j.generated),
    labour: () => dated("labour", "d.labour", deriveLabour, (v) => v.month, (j) => j.generated),
    vehicles: () => dated("vehicles", "d.vehicles", deriveVehicles, (v) => v.month, (j) => j.generated),
    tourism: () => dated("tourism", "d.tourism", deriveTourism, (v) => v.month, (j) => j.generated),

    /* The districts of one state with their population, from the same yearly file as the district list. */
    districtPopulation: (stateId) => stateById(stateId)
      ? dated("districts", "d.districts." + stateId, (geo) => deriveDistrictRows(geo, stateId), (v) => v.year + "-01-01", (j) => j.generated)
      : Promise.resolve(unavailable("districts", "no_area")),
  };
  /* Settings > Data sources looks each Discover source up by its id. */
  a.sourceCheck = (id) => (["population", "states", "gdp", "labour", "vehicles", "tourism"].includes(id) ? a[id]() : Promise.resolve(null));
  return a;
}
