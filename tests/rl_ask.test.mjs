// Ask RakyatLens (rule-based) and My Area ordering: the question reader, the answers built from a fake data layer,
// honesty rules (no invented numbers, no cost-of-living claim by state), share links, and the text keys in both languages.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseQuestion, routeQuestion, normalize, editDistance, wordMatch, extractLitres, extractStates, SUGGESTIONS } from "../public/rl/ask.js";
import { buildAnswer, MAX_LITRES } from "../public/rl/ask-answer.js";
import { orderCards, placeLabel, validArea, districtSupported, AREA_PLAN } from "../public/rl/area-priority.js";
import { createData } from "../public/rl/data.js";
import { createStore, memoryStorage } from "../public/rl/store.js";
import { setLang, DICTS } from "../public/rl/i18n.js";
import { parseHash } from "../public/rl/router.js";
import { STATES } from "../public/rl/areas.js";

const NOW = new Date("2026-12-09T03:00:00Z");
const real = (f) => JSON.parse(fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8"));
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const intent = (q) => parseQuestion(q).intent;

/* ---------------------------------------------------------------- the question reader */

test("reader: English and Bahasa Melayu phrasings reach the right intent", () => {
  const table = {
    "How much is petrol?": "fuel", "what is the RON95 price": "fuel", "ron 95 price": "fuel", "harga minyak hari ini": "fuel", "harga petrol sekarang": "fuel",
    "is petrol cheaper in Johor": "fuel", "diesel price": "fuel",
    "how much to fill a 50-litre tank": "fuel_fill", "How much to fill 40 litres?": "fuel_fill", "berapa kos isi tangki 50 liter": "fuel_fill",
    "isi 30 liter minyak berapa": "fuel_fill", "fill a tank": "fuel_fill", "cost of 7.5l of petrol": "fuel_fill", "tangki penuh berapa": "fuel_fill",
    "Is inflation going up?": "inflation", "adakah inflasi meningkat": "inflation", "what is the cost of living": "inflation", "harga barang naik": "inflation", "CPI": "inflation",
    "which state is cheaper to live in": "cheaper_state", "negeri mana paling murah": "cheaper_state", "is Selangor more expensive than Johor": "cheaper_state",
    "cost of living in Penang": "cheaper_state", "negeri mana lebih murah untuk tinggal": "cheaper_state",
    "what is happening today": "today", "apa berlaku hari ini": "today", "give me a summary": "today", "ringkasan hari ini": "today",
    "will it rain today": "weather", "weather in Penang": "weather", "hujan tak hari ni": "weather", "cuaca di Johor": "weather",
    "how many people live in Malaysia": "population", "population of Selangor": "population", "berapa penduduk Malaysia": "population",
    "what is the unemployment rate": "jobs", "kadar pengangguran": "jobs", "jobs": "jobs",
    "how is the economy": "gdp", "gdp growth": "gdp", "KDNK": "gdp", "pertumbuhan ekonomi": "gdp",
    "median household income": "income", "berapa gaji purata": "income", "is my salary keeping up with prices": "pay_check", "gaji saya cukup tak": "pay_check",
    "price of eggs": "groceries", "harga telur": "groceries", "cooking oil price": "groceries", "harga minyak masak": "groceries",
    "tourist arrivals": "tourism", "pelancong asing": "tourism", "electric cars": "transport", "kenderaan elektrik": "transport",
    "compare Selangor and Johor": "compare_states", "Selangor": "compare_states", "bandingkan Kedah dan Perlis": "compare_states",
    "dark mode": "settings", "tukar bahasa": "settings", "who are you": "help", "are you AI": "help", "hello": "help", "apa boleh awak buat": "help",
    "bus timetable": "unsupported", "ada banjir tak": "unsupported", "bitcoin price": "unsupported",
  };
  for (const [q, want] of Object.entries(table)) assert.equal(intent(q), want, q);
});

test("reader: typos are forgiven for longer words, and the fix is reported; short words stay exact", () => {
  assert.equal(intent("petrl price"), "fuel");
  assert.deepEqual(parseQuestion("petrl price").corrections, [{ from: "petrl", to: "petrol" }]);
  assert.equal(intent("inflaton rate"), "inflation");
  assert.equal(intent("unemploymnt"), "jobs");
  assert.equal(intent("grocrie prices"), "groceries");
  assert.equal(intent("weathr today"), "weather");
  assert.equal(intent("populaton of selangur"), "population");
  assert.deepEqual(parseQuestion("populaton of selangur").states, ["selangor"]);
  assert.equal(intent("hotel prices"), null, "'hot' must not match 'hotel'");
  assert.equal(intent("hotl"), null);
  assert.equal(intent("zzz qqq"), null); assert.equal(intent("   "), null); assert.equal(intent(null), null); assert.equal(intent(undefined), null);
  assert.equal(intent("information"), null, "not a typo of inflation");
  assert.equal(parseQuestion("ron 95").corrections.length, 0, "ron95 is never 'corrected' to ron97");
});

test("reader: litres, states, and helpers", () => {
  assert.equal(extractLitres("how much to fill a 50-litre tank"), 50);
  assert.equal(extractLitres("40 liter"), 40); assert.equal(extractLitres("7,5 l"), 7.5); assert.equal(extractLitres("7.5L please"), 7.5);
  assert.equal(extractLitres("ron95 litre"), null, "a grade is not a quantity"); assert.equal(extractLitres("how much is petrol"), null);
  assert.equal(parseQuestion("how much to fill a tank").litres, 50); assert.equal(parseQuestion("how much to fill a tank").assumedLitres, true);
  assert.equal(parseQuestion("fill 20 litres").assumedLitres, false);
  assert.deepEqual(extractStates(normalize("selangor vs johor bahru").split(" ")), ["selangor", "johor"]);
  assert.deepEqual(parseQuestion("penang or kl").states, ["pulau-pinang", "wp-kuala-lumpur"]);
  assert.deepEqual(parseQuestion("negeri sembilan").states, ["negeri-sembilan"]);
  for (const s of STATES) assert.ok(parseQuestion("tell me about " + s.name).states.includes(s.id), s.name);
  assert.equal(editDistance("petrol", "petrl"), 1); assert.equal(editDistance("ab", "ba"), 1);
  assert.equal(wordMatch("groceries", "grocer"), 2); assert.equal(wordMatch("hotel", "hot"), 0); assert.equal(wordMatch("kerap", "kerja"), 0, "two edits is too far for a five-letter word");
  assert.equal(normalize("What's  the PETROL price?!"), "whats the petrol price");
});

test("reader: the old routing function still works for links", () => {
  assert.deepEqual(routeQuestion("How much is petrol?"), { route: "living", topic: "fuel" });
  assert.deepEqual(routeQuestion("will it rain"), { route: "home", topic: "weather" });
  assert.equal(routeQuestion("zzz"), null);
});

test("suggested questions: every one, in both languages, is understood as what it is about", () => {
  const want = { 1: "fuel", 2: "fuel_fill", 3: "inflation", 4: "cheaper_state", 5: "today", 6: "weather", 7: "jobs", 8: "population" };
  assert.deepEqual(SUGGESTIONS, [1, 2, 3, 4, 5, 6, 7, 8]);
  for (const lang of ["en", "ms"]) for (const n of SUGGESTIONS) assert.equal(intent(DICTS[lang]["aq_sug_" + n]), want[n], lang + " " + n + ": " + DICTS[lang]["aq_sug_" + n]);
});

/* ---------------------------------------------------------------- answers from a fake data layer */

function files() {
  const slow = real("slow.json"); slow.generated = "2026-12-08";
  slow.fuel.latest = { ...slow.fuel.latest, date: "2026-12-03", ron95: 3.42, ron95_budi95: 1.99 };
  slow.fuel.prev = { ...slow.fuel.prev, date: "2026-11-26", ron95: 3.47 };
  slow.fuel.rows = [...slow.fuel.rows.slice(0, -2), ["2026-11-26", 3.47, 3.7, 4.47], ["2026-12-03", 3.42, 3.65, 4.42]];
  slow.holidays = [["2026-12-12", "Sample Holiday", 0, ["*"]]];
  const series = real("series.json"); series.generated = "2026-12-08";
  const shift = (pts, endMonth, step = 1) => pts.map((p, i, a) => { const d = new Date(Date.UTC(2026, endMonth - step * (a.length - 1 - i), 1)); return [d.toISOString().slice(0, 10), ...p.slice(1)]; });
  const head = series.economy.cpi.find((c) => c.name === "headline");
  head.pts = shift(head.pts.slice(-240), 9); series.economy.states.forEach((s) => { s.pts = shift(s.pts, 9); });
  series.economy.lfs = shift(series.economy.lfs.slice(-40), 9);
  series.economy.gdp = shift(series.economy.gdp.slice(-20), 6, 3);
  const geo = real("geo.json"); geo.generated = "2026-12-08";
  const prices = real("prices.json"); prices.generated = "2026-12-08"; prices.asOf = "2026-12-07";
  prices.months = prices.months.map((_, i, a) => new Date(Date.UTC(2026, 11 - (a.length - 1 - i), 1)).toISOString().slice(0, 7)); prices.partial = prices.months[prices.months.length - 1];
  const wx = { current: { time: "2026-12-09T10:45", temperature_2m: 31.2, weather_code: 61 }, daily: { temperature_2m_max: [33], temperature_2m_min: [24], precipitation_probability_max: [70] } };
  return { "/slow.json": slow, "/series.json": series, "/geo.json": geo, "/prices.json": prices, "/v1/forecast": wx };
}
function net(routes) {
  return async (url) => {
    const p = new URL(url, "https://x.test").pathname, r = routes[p];
    if (r instanceof Error) throw r;
    return r ? respond(r) : respond({ error: "data_unavailable", reason: "no_data_yet" }, 503);
  };
}
const mk = (routes = files(), area = null) => {
  const store = createStore(memoryStorage(), { language: "en" });
  return { data: createData({ fetchFn: net(routes), store, now: () => NOW }), area };
};
const ask = (q, deps, lang = "en") => { setLang(lang); return buildAnswer(parseQuestion(q), { now: () => NOW, ...deps }); };
const text = (a) => [a.headline, ...a.lines.map((l) => l.text + " " + (l.src || "")), ...a.notes, ...a.sources.map((s) => s.period + " " + s.coverage)].join(" | ");

test("fuel price: both prices, dated, sourced; no claim about who qualifies, no state breakdown claimed", async () => {
  const a = await ask("how much is petrol", mk());
  assert.equal(a.kind, "data"); assert.equal(a.status, "latest");
  assert.match(a.headline, /RM 3\.42 a litre/); assert.match(a.headline, /3 Dec 2026/);
  assert.match(text(a), /BUDI95 price is RM 1\.99/); assert.match(text(a), /does not check who does/);
  assert.equal(a.sources[0].r.meta.source, "data.gov.my"); assert.equal(a.sources[0].r.meta.observed, "2026-12-03");
  const b = await ask("is petrol cheaper in Johor", mk());
  assert.match(text(b), /single national price/); assert.match(text(b), /cannot say whether prices differ/);
});

test("fill-up: litres are taken from the words, the sum is exact, and it is labelled a calculation", async () => {
  const a = await ask("how much to fill a 50-litre tank", mk());
  assert.equal(a.kind, "estimate"); assert.equal(a.status, "estimate");
  assert.match(a.headline, /50 litres/); assert.match(a.headline, /RM 171\.00/);                              // 50 x 3.42
  assert.match(text(a), /Calculation: 50 litres × RM 3\.42 = RM 171\.00/); assert.match(text(a), /BUDI95 price \(RM 1\.99 a litre\).*RM 99\.50/);
  assert.match(text(a), /does not check who qualifies/); assert.match(text(a), /estimate/);
  assert.equal(a.actions[0].hash, "#/living?calc=fuel&m=fill&src=market&l=50");
  const odd = await ask("how much to fill 7.5 litres", mk());
  assert.match(odd.headline, /7\.5 litres/); assert.match(odd.headline, /RM 25\.65/);
  const guess = await ask("how much to fill a tank", mk());
  assert.match(text(guess), /did not say how many litres, so I used 50 litres/);
  for (const bad of ["fill 0 litres", "fill 9999 litres"]) {
    const r = await ask(bad, mk());
    assert.equal(r.kind, "limit", bad); assert.match(r.headline, new RegExp("1 to " + MAX_LITRES)); assert.ok(!/RM \d/.test(r.headline));
  }
});

test("fill-up with no published price: unavailable, no figure, and a way to type a price", async () => {
  const f = files(); delete f["/slow.json"];
  const a = await ask("how much to fill a 50 litre tank", mk(f));
  assert.equal(a.kind, "unavailable"); assert.ok(a.unavailable); assert.ok(!/RM \d/.test(text(a)), text(a));
  assert.match(a.actions[0].hash, /src=own/);
  const p = await ask("how much is petrol", mk(f));
  assert.equal(p.kind, "unavailable"); assert.ok(!/RM \d/.test(text(p)));
});

test("which state is cheaper: says plainly there is no such data, shows only what is supported", async () => {
  const a = await ask("which state is cheaper to live in", mk(files(), { state: "selangor", district: null }));
  assert.equal(a.kind, "limit");
  assert.match(a.headline, /can't tell you which state is cheaper/); assert.match(a.headline, /no cost-of-living measure by state/);
  const all = text(a);
  assert.match(all, /rate of change|how fast its prices changed/); assert.match(all, /not a price level/);
  assert.match(all, /grocery price level, not the cost of living/);
  assert.ok(!/(cheaper|cheapest|dearer|more expensive) (than|in) (Johor|Selangor|Kedah)/i.test(all.replace(a.headline, "")), "no ranking is claimed");
  assert.equal(a.actions[1].hash, "#/discover?topic=states&states=selangor");
  const two = await ask("is Selangor more expensive than Johor", mk());
  assert.equal(two.kind, "limit"); assert.match(text(two), /Selangor's rate is [\d.]+ points (higher|lower) than Johor's|about the same rate/);
  assert.equal(two.actions[1].hash, "#/discover?topic=states&states=selangor%2Cjohor");
  assert.match(text(two), /not a price level/);
});

test("inflation: latest rate, whether it moved, state rate as a rate only; uses My Area and says so", async () => {
  const a = await ask("is inflation going up", mk(files(), { state: "johor", district: null }));
  assert.equal(a.kind, "data"); assert.match(a.headline, /Prices are -?[\d.]+% (higher|lower) than a year ago|about the same/);
  assert.match(text(a), /The yearly rate was [\d.]+% in .* so it (has edged up|has eased|is unchanged)/);
  assert.match(text(a), /In Johor, prices are/); assert.match(text(a), /Using your saved state, Johor\./);
  assert.equal(a.sources[0].r.meta.source, "OpenDOSM"); assert.equal(a.sources[0].period, "Oct 2026");
  const nostate = await ask("is inflation going up", mk());
  assert.ok(!/saved state/.test(text(nostate)));
  const named = await ask("inflation in Kedah and Perak", mk(files(), { state: "johor" }));
  assert.match(text(named), /In Kedah/); assert.match(text(named), /In Perak/); assert.ok(!/In Johor/.test(text(named)), "a named state beats the saved one");
  assert.equal(named.share.hash, "#/living?topic=inflation");
});

test("compare states: population figures from Discover's data, labelled as people not prices", async () => {
  const a = await ask("compare Selangor and Johor", mk());
  assert.equal(a.kind, "data"); assert.match(a.headline, /Selangor, Johor compare on population/); assert.equal(a.lines.length >= 3, true);
  assert.match(text(a), /Selangor: about [\d.]+ million people/); assert.match(text(a), /not prices or the cost of living/);
  assert.equal(a.share.hash, "#/discover?topic=states&states=selangor%2Cjohor");
  const none = await ask("compare states", mk());
  assert.equal(none.kind, "needs_area"); assert.ok(!/\d/.test(none.headline));
});

test("weather, jobs, GDP, population, income, groceries, tourism: real figures with source and date, or unavailable", async () => {
  const d = mk();
  const wx = await ask("will it rain in Selangor", d);
  assert.match(wx.headline, /Rain, 31°C near Shah Alam, Selangor right now/); assert.match(text(wx), /70% chance of rain/); assert.equal(wx.status, "live");
  const noArea = await ask("will it rain", mk());
  assert.equal(noArea.kind, "needs_area"); assert.equal(noArea.actions[0].hash, "#/settings");
  const area = await ask("will it rain", mk(files(), { state: "perak" }));
  assert.match(area.headline, /near Ipoh, Perak/); assert.match(text(area), /saved state, Perak/);
  const jobs = await ask("unemployment rate", d); assert.match(jobs.headline, /% of people in the labour force were unemployed in/); assert.equal(jobs.share.hash, "#/discover?topic=jobs");
  const gdp = await ask("how is the economy", d); assert.match(gdp.headline, /The economy (grew|shrank|was about)/); assert.match(gdp.sources[0].period, /^Q\d 20\d\d$/);
  const pop = await ask("how many people live in malaysia", d); assert.match(pop.headline, /About [\d.]+ million people live in Malaysia/);
  const inc = await ask("median household income", d); assert.match(inc.headline, /median household income in Malaysia is RM [\d,]+ a month/);
  const gro = await ask("price of eggs", d);
  assert.equal(gro.kind, "estimate"); assert.match(gro.headline, /fixed basket of \d+ everyday items cost/); assert.match(text(gro), /not the official price index/);
  const pay = await ask("is my salary keeping up with prices", d); assert.equal(pay.kind, "estimate"); assert.equal(pay.actions[0].hash, "#/living?calc=pay");
  const tour = await ask("tourist arrivals", d);                    // the tourism collector is off in this fake network
  assert.equal(tour.kind, "unavailable"); assert.ok(!/\d/.test(tour.headline));
});

test("today: a short summary from the cards; missing sources are named, never filled in", async () => {
  const a = await ask("what is happening today", mk(files(), { state: "selangor" }));
  assert.equal(a.kind, "summary"); assert.match(a.headline, /Today, Wednesday, 9 December/);
  assert.ok(a.lines.length >= 4); assert.ok(a.lines.every((l) => l.src && /·/.test(l.src)), "each line has its source and period");
  const f = files(); delete f["/series.json"]; delete f["/v1/forecast"];
  const part = await ask("what is happening today", mk(f, { state: "selangor" }));
  assert.match(text(part), /Not available right now: inflation, jobs, weather\./); assert.ok(!/higher than a year ago|unemployment rate is/.test(text(part)));
  const none = await ask("what is happening today", mk({}));
  assert.equal(none.kind, "unavailable");
});

test("help, unsupported and no-match: honest, say it is rule-based, offer suggestions", async () => {
  const h = await ask("are you AI", mk()); assert.equal(h.kind, "help"); assert.match(h.headline, /rule-based, not AI/); assert.equal(h.suggest, true);
  const u = await ask("bus timetable", mk()); assert.equal(u.kind, "limit"); assert.match(u.headline, /can't answer that yet/); assert.equal(u.suggest, true);
  const n = await ask("asdf qwerty", mk()); assert.equal(n.kind, "nomatch"); assert.match(n.headline, /can't answer that yet/); assert.match(n.notes[0], /rule-based, not AI/); assert.equal(n.suggest, true);
  assert.equal(n.share, null);
});

test("the answer builder never throws and never prints undefined, NaN or null, in either language", async () => {
  const broken = { fuelDetail: () => { throw new Error("x"); } };
  setLang("en");
  const bad = await buildAnswer(parseQuestion("how much is petrol"), { data: broken });
  assert.equal(bad.kind, "unavailable");
  const qs = ["how much is petrol", "fill 50 litres", "inflation", "which state is cheaper", "compare selangor and johor", "weather in penang", "what is happening today",
    "unemployment", "gdp", "population", "salary", "groceries", "tourists", "electric cars", "is my pay keeping up", "dark mode", "help", "bus", "zzz"];
  for (const lang of ["en", "ms"]) for (const q of qs) {
    const a = await ask(q, mk(files(), { state: "selangor", district: "Petaling" }), lang);
    const all = text(a) + a.actions.map((x) => x.label).join(" ") + (a.share ? a.share.text : "");
    assert.ok(!/undefined|NaN|\bnull\b|\[aq_|\[dc_|\[lv_|\[[a-z]+_[a-z_]+\]/.test(all), lang + " " + q + ": " + all);
  }
});

test("shared links open the right screen and state", async () => {
  const d = mk(files(), { state: "selangor" });
  for (const q of ["how much is petrol", "fill 40 litres", "is inflation going up", "compare selangor and johor", "unemployment", "how is the economy", "weather", "what is happening today", "which state is cheaper"]) {
    const a = await ask(q, d);
    assert.ok(a.share, q);
    const { name, params } = parseHash(a.share.hash);
    assert.ok(["home", "living", "discover", "calculations", "grocery"].includes(name), q + " " + a.share.hash);
    if (q === "how much is petrol") assert.equal(name, "home", "petrol now lives on Home");
    else if (name === "home" && !params.topic) { assert.ok(params.ask, q); assert.equal(params.st, "selangor", "a saved state is carried so the link shows the same state"); }
    else assert.ok(params.topic || params.calc, q + " " + a.share.hash);
    assert.match(a.share.text, /Via RakyatLens\.$/);
  }
  assert.equal(parseHash((await ask("fill 40 litres", d)).share.hash).params.l, "40");
  // a link that carries its own state wins over the opener's
  setLang("en");
  const parsed = parseQuestion("will it rain"); parsed.linkState = "sabah";
  const a = await buildAnswer(parsed, { data: d.data, area: { state: "sabah", district: null } });
  assert.match(a.headline, /Kota Kinabalu, Sabah/); assert.match(text(a), /state in the link, Sabah/); assert.equal(parseHash(a.share.hash).params.st, "sabah");
});

test("every text key used by the answers exists in English and Bahasa Melayu", () => {
  const src = ["ask-answer.js", "ask-view.js", "share-ui.js", "views/home.js", "views/living.js", "views/calculations.js", "views/calc-facts.js", "views/calc-cards.js", "views/grocery.js", "views/kit.js"].map((f) => fs.readFileSync(new URL("../public/rl/" + f, import.meta.url), "utf8")).join("\n");
  const used = new Set([...src.matchAll(/"((?:aq|ar)_[a-z_0-9]+)"/g)].map((m) => m[1]));
  assert.ok(used.size > 40, String(used.size));
  for (const k of [...used].filter((x) => !x.endsWith("_"))) for (const lang of ["en", "ms"]) assert.ok(DICTS[lang][k], lang + " is missing " + k);
});

/* ---------------------------------------------------------------- My Area */

test("My Area: cards that use the area come first, nothing is dropped, and with no area the usual order stays", () => {
  const living = ["fuel", "inflation", "income"];
  assert.deepEqual(orderCards("living", living, null), living);
  assert.deepEqual(orderCards("living", living, { state: "atlantis" }), living, "an unknown state counts as no area");
  assert.deepEqual(orderCards("living", living, { state: "selangor" }), ["fuel", "inflation", "income"]);
  const grocery = ["basket", "movers", "items", "places"];
  assert.deepEqual(orderCards("grocery", grocery, null), grocery);
  assert.deepEqual(orderCards("grocery", grocery, { state: "selangor" }), ["basket", "places", "movers", "items"]);
  const discover = ["population", "gdp", "jobs", "states", "districts", "tourism", "transport"];
  assert.deepEqual(orderCards("calculations", discover, null), discover);
  assert.deepEqual(orderCards("calculations", discover, { state: "johor", district: "Muar" }), ["population", "states", "districts", "gdp", "jobs", "tourism", "transport"]);
  const home = ["fuel", "weather", "brief", "tools"];
  assert.deepEqual(orderCards("home", home, null), ["fuel", "brief", "tools", "weather"], "without a state the weather card is only an invitation, so it moves down");
  assert.deepEqual(orderCards("home", ["fuel", "weather", "brief", "tools", "area"], { state: "perak" }), ["fuel", "area", "weather", "brief", "tools"]);
  for (const screen of Object.keys(AREA_PLAN)) for (const a of [null, { state: "perak" }]) {
    const ids = [...AREA_PLAN[screen].anchor, ...AREA_PLAN[screen].use, "other"];
    assert.deepEqual(orderCards(screen, ids, a).slice().sort(), ids.slice().sort(), "same cards in, same cards out");
  }
  assert.deepEqual(orderCards("nowhere", ["a", "b"], { state: "perak" }), ["a", "b"]);
});

test("My Area: labels, validation, and district support", () => {
  assert.equal(placeLabel({ state: "selangor", district: "Petaling" }), "Selangor, Petaling"); assert.equal(placeLabel({ state: "johor" }), "Johor");
  assert.equal(placeLabel(null), ""); assert.equal(placeLabel({ state: "mars" }), "");
  assert.deepEqual(validArea({ state: "kedah", district: "" }), { state: "kedah", district: null }); assert.equal(validArea({ state: "x" }), null);
  assert.equal(districtSupported({ state: "selangor", district: "Petaling" }, ["Petaling", "Klang"]), true);
  assert.equal(districtSupported({ state: "selangor", district: "Nowhere" }, ["Petaling"]), false);
  assert.equal(districtSupported({ state: "wp-labuan", district: "X" }, []), false, "a federal territory has no districts");
  assert.equal(districtSupported({ state: "selangor", district: null }, ["Petaling"]), null);
  assert.equal(districtSupported({ state: "selangor", district: "Petaling" }, null), null, "an unloaded list proves nothing");
});

test("My Area district data comes only from the districts the data really has", async () => {
  const { data } = mk();
  const sel = await data.districtPopulation("selangor");
  assert.equal(sel.status, "latest"); assert.ok(sel.value.rows.length > 5); assert.ok(sel.value.rows.every((r) => r.pop > 0));
  const kl = await data.districtPopulation("wp-kuala-lumpur");
  assert.deepEqual(kl.value.rows, [], "a federal territory has no district rows, so Home says so instead of inventing one");
  const none = await data.districtPopulation("atlantis");
  assert.equal(none.status, "unavailable");
});
