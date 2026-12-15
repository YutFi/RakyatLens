// /api/rapid-alerts (and its older name /rapid_alerts.json): the stored copy is served only while fresh (30 minutes).
// An older copy is refreshed from jina; if jina gives nothing, the old copy keeps its own timestamp.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = (kv) => ({
  RAKYATLENS_DATA: { async get(k) { return k === "rapid" ? kv : null; } },
  ASSETS: { async fetch() { return new Response("asset"); } },
});
const get = (e, path) => worker.fetch(new Request("https://rl.test" + path), e, { waitUntil() {} });
async function withFetch(stub, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const copy = (updated) => JSON.stringify({ updated, latest: { title: "Laluan ditutup", url: "https://x", excerpt: "", ts: 1 } });

test("a fresh rapid copy is served without asking jina", async () => {
  let calls = 0;
  const fresh = new Date(Date.now() - 5 * 60e3).toISOString();
  const res = await withFetch(async () => { calls++; return new Response("x"); },
    () => get(env(copy(fresh)), "/api/rapid-alerts"));
  assert.equal((await res.json()).updated, fresh);
  assert.equal(calls, 0);
});

test("an old rapid copy is refreshed from jina, and when jina gives nothing the old copy is kept with its own time", async () => {
  const old = new Date(Date.now() - 3 * 3600e3).toISOString();
  const res = await withFetch(async () => new Response("", { status: 429 }),
    () => get(env(copy(old)), "/rapid_alerts.json"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.updated, old);
  assert.equal(body.latest.title, "Laluan ditutup");
});
