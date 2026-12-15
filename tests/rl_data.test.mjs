// The data layer with a fake network: success, empty KV, outage, saved copy, too-old data, bad data.
import test from "node:test";
import assert from "node:assert/strict";
import { createData } from "../public/rl/data.js";
import { createStore, memoryStorage } from "../public/rl/store.js";

const NOW = new Date("2026-12-09T03:00:00Z");   // 11:00 in Kuala Lumpur
const slowOk = { generated: "2026-12-08", fuel: { latest: { date: "2026-12-03", ron95: 3.42, ron95_budi95: 1.99 }, prev: { date: "2026-11-26", ron95: 3.47 } },
  holidays: [["2026-12-25", "Christmas Day", 1, ["*"]]] };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
function net(routes) {
  const calls = [];
  const fn = async (url) => {
    calls.push(String(url));
    const path = new URL(url, "https://x.test").pathname;
    const r = routes[path];
    const out = r ? r() : json({ error: "data_unavailable", reason: "no_data_yet" }, 503);
    if (out instanceof Error) throw out;     // a route returning an Error simulates a network failure
    return out;
  };
  fn.calls = calls;
  return fn;
}
const mk = (routes, store = createStore(memoryStorage(), { language: "en" })) => ({ store, calls: null, data: createData({ fetchFn: net(routes), store, now: () => NOW }) });

test("fuel: fresh data is 'latest' and carries source, dates and both prices", async () => {
  const { data } = mk({ "/slow.json": () => json(slowOk) });
  const r = await data.fuel();
  assert.equal(r.status, "latest");
  assert.equal(r.value.ron95, 3.42); assert.equal(r.value.budi95, 1.99);
  assert.equal(r.meta.observed, "2026-12-03"); assert.equal(r.meta.updated, "2026-12-08");
  assert.equal(r.meta.source, "data.gov.my"); assert.equal(r.meta.saved, false);
});

test("a file is requested once however many cards need it", async () => {
  const fetchFn = net({ "/slow.json": () => json(slowOk) });
  const data = createData({ fetchFn, store: null, now: () => NOW });
  await Promise.all([data.fuel(), data.holiday(null)]);
  assert.equal(fetchFn.calls.filter((u) => u.endsWith("/slow.json")).length, 1);
});

test("empty KV (503 data_unavailable) is 'unavailable' with the reason, and no value", async () => {
  const { data } = mk({});
  const r = await data.fuel();
  assert.equal(r.status, "unavailable"); assert.equal(r.reason, "no_data_yet"); assert.equal(r.value, null);
});

test("data past its maximum age is unavailable, not shown as current", async () => {
  const old = { ...slowOk, generated: "2026-12-08", fuel: { latest: { date: "2026-08-06", ron95: 3.77 } } };
  const r = await mk({ "/slow.json": () => json(old) }).data.fuel();
  assert.equal(r.status, "unavailable"); assert.equal(r.reason, "too_old");
});

test("malformed data is unavailable (bad_data)", async () => {
  const r = await mk({ "/slow.json": () => json({ generated: "2026-12-08", fuel: {} }) }).data.fuel();
  assert.equal(r.status, "unavailable"); assert.equal(r.reason, "bad_data");
});

test("offline: the last good copy comes back as 'historical', flagged as saved", async () => {
  const store = createStore(memoryStorage(), { language: "en" });
  await mk({ "/slow.json": () => json(slowOk) }, store).data.fuel();                       // online visit saves a copy
  const r = await mk({ "/slow.json": () => new Error("offline") }, store).data.fuel();     // later, no network
  assert.equal(r.status, "historical"); assert.equal(r.meta.saved, true);
  assert.equal(r.value.ron95, 3.42); assert.ok(r.meta.savedAt);
});

test("offline with no saved copy is unavailable (network)", async () => {
  const r = await mk({ "/slow.json": () => new Error("offline") }).data.fuel();
  assert.equal(r.status, "unavailable"); assert.equal(r.reason, "network");
});

test("a saved copy that has become too old is dropped", async () => {
  const store = createStore(memoryStorage(), { language: "en" });
  store.set("saved.fuel", JSON.stringify({ value: { date: "2026-08-06", ron95: 3.77 }, observed: "2026-08-06", updated: "2026-08-07", savedAt: "2026-08-07T00:00:00Z" }));
  const r = await mk({ "/slow.json": () => new Error("offline") }, store).data.fuel();
  assert.equal(r.status, "unavailable");
});

test("holiday: state-aware, and empty or missing data is unavailable (the line is left out, nothing invented)", async () => {
  const { data } = mk({ "/slow.json": () => json(slowOk) });
  const r = await data.holiday("selangor");
  assert.equal(r.status, "latest"); assert.equal(r.value.name, "Christmas Day"); assert.equal(r.value.inDays, 16);
  const none = await mk({ "/slow.json": () => json({ ...slowOk, holidays: [] }) }).data.holiday("selangor");
  assert.equal(none.status, "unavailable"); assert.equal(none.reason, "no_data");
});

test("districts: listed for a state, empty for a federal territory", async () => {
  const geo = { generated: "2026-12-08", district: { year: 2025, list: [{ n: "Petaling", s: "Selangor" }, { n: "Klang", s: "Selangor" }, { n: "Kuching", s: "Sarawak" }] } };
  const { data } = mk({ "/geo.json": () => json(geo) });
  assert.deepEqual((await data.districts("selangor")).value, ["Klang", "Petaling"]);
  assert.deepEqual((await data.districts("wp-kuala-lumpur")).value, []);
});

test("weather without a state is unavailable (no_area) and makes no request", async () => {
  const fetchFn = net({});
  const r = await createData({ fetchFn, now: () => NOW }).weather(null);
  assert.equal(r.reason, "no_area"); assert.equal(fetchFn.calls.length, 0);
});

test("weather: live when the request works, uses the capital's rounded coordinates, saved copy expires after 30 minutes", async () => {
  const om = { current: { time: "2026-12-09T10:45", temperature_2m: 30.4, weather_code: 3 }, daily: { temperature_2m_max: [32], temperature_2m_min: [24], precipitation_probability_max: [60] } };
  const store = createStore(memoryStorage(), { language: "en" });
  const fetchFn = net({ "/v1/forecast": () => json(om) });
  const live = await createData({ fetchFn, store, now: () => NOW }).weather("selangor");
  assert.equal(live.status, "live"); assert.equal(live.value.temp, 30); assert.equal(live.value.rainChance, 60);
  assert.match(fetchFn.calls[0], /latitude=3\.07&longitude=101\.52/);
  const failing = net({ "/v1/forecast": () => new Error("offline") });
  const soon = await createData({ fetchFn: failing, store, now: () => new Date(NOW.getTime() + 10 * 60e3) }).weather("selangor");
  assert.equal(soon.status, "historical"); assert.equal(soon.meta.saved, true);
  const late = await createData({ fetchFn: failing, store, now: () => new Date(NOW.getTime() + 60 * 60e3) }).weather("selangor");
  assert.equal(late.status, "unavailable");
});

test("weather with unusable data is unavailable", async () => {
  const r = await mk({ "/v1/forecast": () => json({ current: { temperature_2m: "hot" } }) }).data.weather("selangor");
  assert.equal(r.status, "unavailable"); assert.equal(r.reason, "bad_data");
});
