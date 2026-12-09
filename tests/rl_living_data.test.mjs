// The data layer for the Living screen, with a fake network: fresh, empty KV, too old, offline with a saved copy.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createData } from "../public/rl/data.js";
import { createStore, memoryStorage } from "../public/rl/store.js";

const NOW = new Date("2026-12-09T03:00:00Z");
const real = (f) => JSON.parse(fs.readFileSync(new URL("../public/" + f, import.meta.url), "utf8"));
const respond = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function files() {
  const slow = real("slow.json"); slow.generated = "2026-12-08";
  slow.fuel.latest = { ...slow.fuel.latest, date: "2026-12-03", ron95: 3.42 };
  slow.fuel.prev = { ...slow.fuel.prev, date: "2026-11-26", ron95: 3.47 };
  slow.fuel.rows = [...slow.fuel.rows.slice(0, -2), ["2026-11-26", 3.47, 3.7, 4.47], ["2026-12-03", 3.42, 3.65, 4.42]];
  const series = real("series.json"); series.generated = "2026-12-08";
  const head = series.economy.cpi.find((c) => c.name === "headline");
  const shift = (pts) => pts.map((p, i, a) => { const d = new Date(Date.UTC(2026, 9 - (a.length - 1 - i), 1)); return [d.toISOString().slice(0, 10), p[1]]; });   // newest = 2026-10
  head.pts = shift(head.pts.slice(-240)); series.economy.states.forEach((s) => { s.pts = shift(s.pts); });
  const geo = real("geo.json"); geo.generated = "2026-12-08";
  const prices = real("prices.json"); prices.generated = "2026-12-08"; prices.asOf = "2026-12-07";
  return { "/slow.json": slow, "/series.json": series, "/geo.json": geo, "/prices.json": prices };
}
function net(routes) {
  const fn = async (url) => {
    const p = new URL(url, "https://x.test").pathname, r = routes[p];
    if (r instanceof Error) throw r;
    return r ? respond(r) : respond({ error: "data_unavailable", reason: "no_data_yet" }, 503);
  };
  return fn;
}
const mk = (routes, store = createStore(memoryStorage(), { language: "en" }), now = () => NOW) => ({ store, data: createData({ fetchFn: net(routes), store, now }) });

test("fuel detail: both prices, dated, with recent weeks; judged like the Home figure", async () => {
  const { data } = mk(files());
  const r = await data.fuelDetail();
  assert.equal(r.status, "latest"); assert.equal(r.value.ron95, 3.42); assert.equal(r.value.budi95, 1.99);
  assert.equal(r.meta.observed, "2026-12-03"); assert.equal(r.meta.source, "data.gov.my"); assert.equal(r.meta.updated, "2026-12-08");
  assert.ok(r.value.recent.length >= 2);
});

test("cpi detail, state cpi, income and district income: sourced, dated and judged", async () => {
  const { data } = mk(files());
  const c = await data.cpiDetail();
  assert.equal(c.status, "latest"); assert.equal(c.value.month, "2026-10-01"); assert.ok(c.value.idx["2026-10"] > 0);
  const s = await data.stateCpi("selangor");
  assert.equal(s.status, "latest"); assert.equal(s.value.name, "Selangor"); assert.match(s.meta.url, /cpi_state/);
  assert.equal((await data.stateCpi(null)).reason, "no_area");
  const i = await data.income();
  assert.equal(i.status, "latest", "the 2024 survey is current in December 2026"); assert.equal(i.value.median, 7017); assert.equal(i.meta.observed, "2024-01-01");
  const d = await data.districtIncome("selangor", "Petaling");
  assert.equal(d.status, "latest"); assert.equal(d.value.median, 10688); assert.match(d.meta.url, /hh_income_district/);
  assert.equal(d.meta.observed, null, "the survey year is not in the data, so none is claimed");
  assert.equal((await data.districtIncome("selangor", "Nowhere")).status, "unavailable");
  assert.equal((await data.districtIncome("selangor", null)).reason, "no_area");
});

test("household income older than its limit is shown as historical, then hidden", async () => {
  const f = files(); f["/slow.json"].fuel.hh = [["2022-01-01", 8479, 6338], ["2023-01-01", 8800, 6600]];
  const old = await mk(f).data.income();          // 2023-01-01 is 1438 days old: past fresh (1100), within stale (1700)
  assert.equal(old.status, "historical");
  f["/slow.json"].fuel.hh = [["2020-01-01", 7089, 5209]];
  assert.equal((await mk(f).data.income()).status, "unavailable");
});

test("groceries: fresh data is latest and carries its dates; data past its age is not shown as current", async () => {
  const { data } = mk(files());
  const g = await data.groceries();
  assert.equal(g.status, "latest"); assert.equal(g.meta.observed, "2026-12-07"); assert.equal(g.meta.updated, "2026-12-08");
  assert.equal(g.value.partial, "2026-08"); assert.ok(g.value.items.length > 100);
  const f = files(); f["/prices.json"].asOf = "2026-10-01";
  const old = await mk(f).data.groceries();
  assert.equal(old.status, "unavailable"); assert.equal(old.reason, "too_old"); assert.equal(old.value, null);
  const f2 = files(); f2["/prices.json"].asOf = "2026-11-10";
  assert.equal((await mk(f2).data.groceries()).status, "historical");
});

test("empty KV and a network outage say so; an outage with a saved copy gives a labelled saved copy", async () => {
  const empty = mk({});
  for (const k of ["fuelDetail", "cpiDetail", "income", "groceries"]) {
    const r = await empty.data[k]();
    assert.equal(r.status, "unavailable", k); assert.equal(r.value, null, k); assert.equal(r.reason, "no_data_yet", k);
  }
  const store = createStore(memoryStorage(), { language: "en" });
  await mk(files(), store).data.groceries(); await mk(files(), store).data.cpiDetail();
  const down = { "/prices.json": new Error("offline"), "/series.json": new Error("offline") };
  const later = () => new Date(NOW.getTime() + 3600e3);
  const g = await mk(down, store, later).data.groceries();
  assert.equal(g.status, "historical"); assert.equal(g.meta.saved, true); assert.ok(g.value.items.length > 100);
  const c = await mk(down, store, later).data.cpiDetail();
  assert.equal(c.status, "historical"); assert.equal(c.meta.saved, true);
  assert.equal((await mk(down, createStore(memoryStorage())).data.groceries()).reason, "network");
});

test("malformed data is unavailable (bad_data), not a crash", async () => {
  const f = files(); f["/prices.json"] = { asOf: "2026-12-07", months: ["2026-12"], basket: {} };
  assert.equal((await mk(f).data.groceries()).reason, "bad_data");
  const f2 = files(); f2["/slow.json"].fuel.hh = "nope";
  assert.equal((await mk(f2).data.income()).reason, "bad_data");
});
