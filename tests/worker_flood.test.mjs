// /api/flood: the KV copy is served only while it is fresh (30 minutes). The hazards collector runs on
// GitHub's schedule, which can slip by hours, so a stale copy is refreshed from JPS, and kept only if that fails.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ORIGIN = "https://rl.test";
const env = (kv) => ({
  RAKYATLENS_DATA: { async get(k) { return k in kv ? kv[k] : null; } },
  ASSETS: { async fetch() { return new Response("asset"); } },
});
const get = (e, path) => worker.fetch(new Request(ORIGIN + path), e, { waitUntil() {} });
async function withFetch(stub, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const minsAgo = (m) => new Date(Date.now() - m * 60e3).toISOString();
const savedCopy = (updated) => JSON.stringify({ updated, at_risk: 1, states: [], stations: [{ name: "Sungai Kelantan", status: "Danger" }] });

test("/api/flood serves a fresh KV copy without asking JPS", async () => {
  let calls = 0;
  const res = await withFetch(async () => { calls++; return new Response("[]"); },
    () => get(env({ flood: savedCopy(minsAgo(5)) }), "/api/flood"));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).stations[0].name, "Sungai Kelantan");
  assert.equal(calls, 0);
});

test("/api/flood reads JPS when the KV copy is over 30 minutes old", async () => {
  const old = minsAgo(240);
  const res = await withFetch(async () => new Response("[]", { headers: { "content-type": "application/json" } }),
    () => get(env({ flood: savedCopy(old) }), "/api/flood"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.stations, [], "live read replaces the stale copy");
  assert.ok(Date.now() - Date.parse(body.updated) < 60e3, "stamped with the time it was read");
});

test("/api/flood keeps the old copy, with its own timestamp, when JPS answers with an error", async () => {
  const old = minsAgo(240);
  const res = await withFetch(async () => new Response("down", { status: 503 }),
    () => get(env({ flood: savedCopy(old) }), "/api/flood"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.updated, old);
  assert.equal(body.stations[0].status, "Danger");
});

test("/api/flood keeps the old copy when the JPS request itself throws", async () => {
  const old = minsAgo(240);
  const res = await withFetch(async () => { throw new TypeError("network"); },
    () => get(env({ flood: savedCopy(old) }), "/api/flood"));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).updated, old);
});

test("/api/flood with no KV copy and a failing JPS still answers 502", async () => {
  const res = await withFetch(async () => new Response("down", { status: 503 }),
    () => get(env({}), "/api/flood"));
  assert.equal(res.status, 502);
});
