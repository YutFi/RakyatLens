// Worker /api/aqi: the KV copy is served only while it is fresh (30 min). A stale copy
// (the 10-minute collector slipped) is refreshed from the live fan-out, and the old copy
// is returned only when the fan-out fails. node --test tests/worker_aqi.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ORIGIN = "https://rl.test";
const CITY_COUNT = 18;

function kvCopy(updatedMs) {
  return JSON.stringify({
    updated: new Date(updatedMs).toISOString(),
    stations: [{ name: "Shah Alam", aqi: 120, pm25: "40.0", time: "2026-12-15T09:00" }],
    worst: null, cleanest: null,
  });
}

function makeEnv(kv) {
  return {
    RAKYATLENS_DATA: { async get(key) { return key in kv ? kv[key] : null; } },
    ASSETS: { async fetch() { return new Response("asset", { status: 200 }); } },
  };
}

// Upstream answers in the Open-Meteo batch shape: one item per city, in CITIES order.
function upstreamOk() {
  const items = Array.from({ length: CITY_COUNT }, (_, i) => ({ current: { us_aqi: 30 + i, pm2_5: 10, time: "2026-12-15T09:00" } }));
  return new Response(JSON.stringify(items), { status: 200, headers: { "content-type": "application/json" } });
}

async function withFetch(impl, run) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => { calls.push(String(input)); return impl(input, init); };
  try { return { result: await run(), calls }; } finally { globalThis.fetch = real; }
}

const aqi = (env) => worker.fetch(new Request(ORIGIN + "/api/aqi"), env, { waitUntil() {} });

test("a fresh KV copy is served as it is, with no upstream call", async () => {
  const fresh = kvCopy(Date.now() - 5 * 60 * 1000);
  const env = makeEnv({ aqi: fresh });
  const { result, calls } = await withFetch(() => { throw new Error("should not be called"); }, () => aqi(env));
  assert.equal(result.status, 200);
  assert.equal(await result.text(), fresh);
  assert.deepEqual(calls, []);
});

test("a stale KV copy (3 hours old) is refreshed from the live fan-out, not served as-is", async () => {
  const env = makeEnv({ aqi: kvCopy(Date.now() - 3 * 60 * 60 * 1000) });
  const before = Date.now();
  const { result, calls } = await withFetch(() => upstreamOk(), () => aqi(env));
  const body = await result.json();
  assert.equal(result.status, 200);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].startsWith("https://air-quality-api.open-meteo.com/"));
  assert.ok(Date.parse(body.updated) >= before - 1000, "updated is the time of the refresh");
  assert.equal(body.stations.length, CITY_COUNT);
  assert.equal(body.worst.name, "Langkawi", "worst is the highest live reading (Langkawi has the top upstream value)");
  assert.equal(body.worst.aqi, 30 + CITY_COUNT - 1);
});

test("a stale KV copy is returned when the live fan-out also fails", async () => {
  const stale = kvCopy(Date.now() - 3 * 60 * 60 * 1000);
  const env = makeEnv({ aqi: stale });
  const { result } = await withFetch(() => { throw new Error("offline"); }, () => aqi(env));
  assert.equal(result.status, 200);
  assert.equal(await result.text(), stale);
});

test("no KV copy and a failed fan-out still answers 200 with the empty shape (client shows unavailable)", async () => {
  const env = makeEnv({});
  const { result } = await withFetch(() => { throw new Error("offline"); }, () => aqi(env));
  assert.equal(result.status, 200);
  assert.deepEqual((await result.json()).stations, []);
});

test("/aqi.json is the same document as /api/aqi: a stale KV copy is not served as current", async () => {
  const old = { updated: new Date(Date.now() - 15 * 3600e3).toISOString(), stations: [{ name: "Miri", aqi: 40 }] };
  const env = {
    RAKYATLENS_DATA: { async get(k) { return k === "aqi" ? JSON.stringify(old) : null; } },
    ASSETS: { async fetch() { return new Response("asset"); } },
  };
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response("down", { status: 503 });
  try {
    const res = await worker.fetch(new Request("https://rl.test/aqi.json"), env, { waitUntil() {} });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).updated, old.updated, "the old copy keeps its own timestamp");
  } finally {
    globalThis.fetch = real;
  }
});
