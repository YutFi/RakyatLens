/* The 16 states and federal territories, with the capital used for the weather card.
 * Coordinates are the capital city, rounded to two decimals: weather is for "your state", never for a
 * person's exact position. The automatic state (locate.js) matches a device position to the nearest of these towns on
 * the device only; the position itself is never stored or sent. `geo` is the name OpenDOSM uses for the state (it is
 * also how district rows in geo.json name their state); `hol` is the id used in the holiday rows. */
export const STATES = [
  { id: "johor", name: "Johor", geo: "Johor", hol: "johor", capital: "Johor Bahru", lat: 1.49, lon: 103.74 },
  { id: "kedah", name: "Kedah", geo: "Kedah", hol: "kedah", capital: "Alor Setar", lat: 6.12, lon: 100.37 },
  { id: "kelantan", name: "Kelantan", geo: "Kelantan", hol: "kelantan", capital: "Kota Bharu", lat: 6.13, lon: 102.24 },
  { id: "melaka", name: "Melaka", geo: "Melaka", hol: "melaka", capital: "Melaka City", lat: 2.19, lon: 102.25 },
  { id: "negeri-sembilan", name: "Negeri Sembilan", geo: "Negeri Sembilan", hol: "negeri-sembilan", capital: "Seremban", lat: 2.73, lon: 101.94 },
  { id: "pahang", name: "Pahang", geo: "Pahang", hol: "pahang", capital: "Kuantan", lat: 3.81, lon: 103.33 },
  { id: "perak", name: "Perak", geo: "Perak", hol: "perak", capital: "Ipoh", lat: 4.6, lon: 101.09 },
  { id: "perlis", name: "Perlis", geo: "Perlis", hol: "perlis", capital: "Kangar", lat: 6.44, lon: 100.2 },
  { id: "pulau-pinang", name: "Pulau Pinang", geo: "Pulau Pinang", hol: "pulau-pinang", capital: "George Town", lat: 5.41, lon: 100.33 },
  { id: "sabah", name: "Sabah", geo: "Sabah", hol: "sabah", capital: "Kota Kinabalu", lat: 5.98, lon: 116.07 },
  { id: "sarawak", name: "Sarawak", geo: "Sarawak", hol: "sarawak", capital: "Kuching", lat: 1.55, lon: 110.36 },
  { id: "selangor", name: "Selangor", geo: "Selangor", hol: "selangor", capital: "Shah Alam", lat: 3.07, lon: 101.52 },
  { id: "terengganu", name: "Terengganu", geo: "Terengganu", hol: "terengganu", capital: "Kuala Terengganu", lat: 5.33, lon: 103.14 },
  { id: "wp-kuala-lumpur", name: "W.P. Kuala Lumpur", geo: "W.P. Kuala Lumpur", hol: "kuala-lumpur", capital: "Kuala Lumpur", lat: 3.14, lon: 101.69, territory: true },
  { id: "wp-labuan", name: "W.P. Labuan", geo: "W.P. Labuan", hol: "wp-labuan", capital: "Labuan", lat: 5.28, lon: 115.23, territory: true },
  { id: "wp-putrajaya", name: "W.P. Putrajaya", geo: "W.P. Putrajaya", hol: "wp-putrajaya", capital: "Putrajaya", lat: 2.93, lon: 101.7, territory: true },
];

export const stateById = (id) => STATES.find((s) => s.id === id) || null;

/* Districts for a state, from the district rows of geo.json ({ n: name, s: state, ... }).
 * Federal territories have no districts in that dataset, so they return []. */
export function districtsFor(stateId, geo) {
  const st = stateById(stateId);
  const list = geo && geo.district && Array.isArray(geo.district.list) ? geo.district.list : [];
  if (!st || st.territory) return [];
  return list
    .filter((d) => d && d.s === st.geo && typeof d.n === "string" && d.n)
    .map((d) => d.n)
    .sort((a, b) => a.localeCompare(b, "en"));
}
