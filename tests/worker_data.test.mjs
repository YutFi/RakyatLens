// Worker behaviour that RakyatLens changed from the original project:
//  - stale cold-start JSON is never served as current data,
//  - the original owner's MCP proxy and www redirect are gone,
//  - the flight-board route is disabled without a key.
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ORIGIN = "https://rl.test";

function makeEnv({ kv = {}, kvThrows = false, extra = {} } = {}) {
  const assetCalls = [];
  const env = {
    RAKYATLENS_DATA: {
      async get(key) {
        if (kvThrows) throw new Error("kv down");
        return key in kv ? kv[key] : null;
      },
    },
    ASSETS: {
      async fetch(req) {
        assetCalls.push(new URL(req.url).pathname);
        return new Response("asset", { status: 200 });
      },
    },
    ...extra,
  };
  return { env, assetCalls };
}

const get = (env, path, init) =>
  worker.fetch(new Request(ORIGIN + path, init), env, { waitUntil() {} });

test("KV value is served with a JSON content type", async () => {
  const { env, assetCalls } = makeEnv({ kv: { slow: '{"generated":"2026-12-09"}' } });
  const res = await get(env, "/slow.json");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /application\/json/);
  assert.equal(await res.text(), '{"generated":"2026-12-09"}');
  assert.deepEqual(assetCalls, []);
});

test("empty KV answers 503 data_unavailable instead of the committed August copy", async () => {
  const { env, assetCalls } = makeEnv();
  const res = await get(env, "/slow.json");
  assert.equal(res.status, 503);
  assert.equal(res.headers.get("x-data-status"), "unavailable");
  assert.equal(res.headers.get("cache-control"), "no-store");
  const body = await res.json();
  assert.equal(body.error, "data_unavailable");
  assert.equal(body.key, "slow");
  assert.equal(body.reason, "no_data_yet");
  assert.deepEqual(assetCalls, [], "static copy must not be consulted");
});

test("a KV outage is reported as kv_error, not as stale data", async () => {
  const { env, assetCalls } = makeEnv({ kvThrows: true });
  const res = await get(env, "/prices.json");
  assert.equal(res.status, 503);
  assert.equal((await res.json()).reason, "kv_error");
  assert.deepEqual(assetCalls, []);
});

test("every collector file is gated the same way", async () => {
  const { env } = makeEnv();
  for (const p of ["/series.json", "/geo.json", "/aqi.json", "/health.json", "/travel.json", "/feed.xml"]) {
    const res = await get(env, p);
    assert.equal(res.status, 503, p);
  }
});

test("ALLOW_STATIC_FALLBACK=1 restores the static copy for local development", async () => {
  const { env, assetCalls } = makeEnv({ extra: { ALLOW_STATIC_FALLBACK: "1" } });
  const res = await get(env, "/slow.json");
  assert.equal(res.status, 200);
  assert.deepEqual(assetCalls, ["/slow.json"]);
});

test("the original MCP proxy is gone: /mcp falls through to static assets and no fetch leaves the Worker", async () => {
  const realFetch = globalThis.fetch;
  let outbound = 0;
  globalThis.fetch = async () => { outbound++; return new Response("x"); };
  try {
    const { env, assetCalls } = makeEnv();
    for (const p of ["/mcp", "/sse", "/openapi.json", "/api/mygov_fuel"]) {
      const res = await get(env, p);
      assert.equal(res.status, 200, p);
    }
    assert.equal(outbound, 0);
    assert.equal(assetCalls.length, 4);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("no hostname of the original owner is special-cased any more", async () => {
  const { env, assetCalls } = makeEnv();
  const res = await worker.fetch(new Request("https://www.malaysia-at-a-glance.com/x"), env, {});
  assert.equal(res.status, 200);
  assert.notEqual(res.status, 301);
  assert.deepEqual(assetCalls, ["/x"]);
});

test("/api/fids without FIDS_API_KEY is disabled, not an unauthenticated upstream call", async () => {
  const realFetch = globalThis.fetch;
  let outbound = 0;
  globalThis.fetch = async () => { outbound++; return new Response("{}"); };
  try {
    const { env } = makeEnv();
    const res = await get(env, "/api/fids?code=A&terminal=KLIA&dayKey=1");
    assert.equal(res.status, 503);
    assert.equal((await res.json()).error, "fids_disabled");
    assert.equal(outbound, 0);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---- RakyatLens app shell at "/", original dashboard at /explorer ----
const assetPaths = (assetCalls) => assetCalls.slice();

test("/ is the app shell: served straight from assets, no KV read, no SEO splice", async () => {
  let kvReads = 0;
  const { env, assetCalls } = makeEnv();
  env.RAKYATLENS_DATA.get = async () => { kvReads++; return "<b>x</b>"; };
  const res = await get(env, "/");
  assert.equal(res.status, 200);
  assert.deepEqual(assetPaths(assetCalls), ["/"]);
  assert.equal(kvReads, 0);
  assert.equal(res.headers.get("x-robots-tag"), null, "the app itself stays indexable");
});

test("/explorer, /explorer/ and /explorer.html all serve the dashboard asset, marked noindex", async () => {
  for (const p of ["/explorer", "/explorer/", "/explorer.html"]) {
    const { env, assetCalls } = makeEnv();
    const res = await get(env, p);
    assert.equal(res.status, 200, p);
    assert.deepEqual(assetPaths(assetCalls), ["/explorer"], p);
    assert.equal(res.headers.get("x-robots-tag"), "noindex", p);
  }
});

test("/explorer still splices the SEO snapshot from KV and keeps noindex and Vary: Cookie", async () => {
  const html = "<html><body><!-- SEO:SNAP -->old<!-- /SEO:SNAP --></body></html>";
  const env = {
    RAKYATLENS_DATA: { async get(k) { return k === "seo_snap" ? "<p>fresh</p><script>x</script>" : null; } },
    ASSETS: { async fetch() { return new Response(html, { status: 200, headers: { "content-type": "text/html" } }); } },
  };
  const res = await get(env, "/explorer");
  const body = await res.text();
  assert.match(body, /<p>fresh<\/p>/);
  assert.ok(!/<script/.test(body), "executable markup in the snapshot is stripped");
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
  assert.match(res.headers.get("vary") || "", /Cookie/);
});

test("a KV outage does not break /explorer", async () => {
  const { env, assetCalls } = makeEnv({ kvThrows: true });
  const res = await get(env, "/explorer");
  assert.equal(res.status, 200);
  assert.deepEqual(assetPaths(assetCalls), ["/explorer"]);
  assert.equal(res.headers.get("x-robots-tag"), "noindex");
});

test("run_worker_first lists every path the Worker handles, so no route silently bypasses it", async () => {
  const fs = await import("node:fs");
  const cfg = JSON.parse(fs.readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));
  const first = cfg.assets.run_worker_first;
  assert.ok(Array.isArray(first), "a path list, not true: static files must not cost a Worker request");
  const src = fs.readFileSync(new URL("../src/index.js", import.meta.url), "utf8");
  const kvPaths = [...src.matchAll(/^\s*"(\/[a-z_]+\.(?:json|xml))":\s*\{ key:/gm)].map((m) => m[1]);
  assert.ok(kvPaths.length >= 15, "found the KV file table");
  for (const p of kvPaths) assert.ok(first.includes(p), `${p} is a KV file and must run the Worker first`);
  for (const p of ["/api/*", "/app.js", "/styles.css", "/index.html", "/explorer", "/explorer/", "/explorer.html"]) assert.ok(first.includes(p), `${p} must run the Worker first`);
  // every /api/ route in the Worker is covered by the /api/* pattern; nothing else under /api is special-cased elsewhere
  const apiRoutes = [...src.matchAll(/pathname === "(\/[^"]+)"/g)].map((m) => m[1]).filter((p) => !p.startsWith("/api/") && !first.includes(p) && p !== "/explorer/" && p !== "/index.html");
  assert.deepEqual(apiRoutes, [], "the Worker compares pathname with paths that are not in run_worker_first");
});

/* /api/aqi: a KV copy is served only while it is fresh. GitHub's collector can skip hours,
   so a stale copy is replaced by a live Open-Meteo read, and kept only if that read fails. */
async function withFetch(stub, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = stub;
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const liveAqi = () => new Response(JSON.stringify({
  current: { us_aqi: 88.4, pm2_5: 20.04, time: "2026-12-15T09:00" },
}), { headers: { "content-type": "application/json" } });
const aqiArray = () => new Response(JSON.stringify(
  Array.from({ length: 18 }, () => ({ current: { us_aqi: 50, pm2_5: 9, time: "2026-12-15T09:00" } }))
), { headers: { "content-type": "application/json" } });

test("/api/aqi serves a fresh KV copy without asking Open-Meteo", async () => {
  const saved = { updated: new Date().toISOString(), stations: [{ name: "Kuala Lumpur", aqi: 76 }, { name: "Miri", aqi: 40 }] };
  const { env } = makeEnv({ kv: { aqi: JSON.stringify(saved) } });
  let calls = 0;
  const res = await withFetch(async () => { calls++; return aqiArray(); }, () => get(env, "/api/aqi"));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).stations[0].aqi, 76);
  assert.equal(calls, 0);
});

test("/api/aqi reads Open-Meteo when the KV copy is more than an hour old", async () => {
  const old = { updated: new Date(Date.now() - 15 * 3600e3).toISOString(), stations: [{ name: "Miri", aqi: 40 }] };
  const { env } = makeEnv({ kv: { aqi: JSON.stringify(old) } });
  const res = await withFetch(async () => aqiArray(), () => get(env, "/api/aqi"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.stations.length, 18, "live read replaces the stale copy");
  assert.ok(Date.now() - Date.parse(body.updated) < 60e3, "the live copy is stamped with the time it was read");
});

test("/api/aqi falls back to the old KV copy when the live read fails, so the page can judge its age", async () => {
  const old = { updated: new Date(Date.now() - 15 * 3600e3).toISOString(), stations: [{ name: "Miri", aqi: 40 }] };
  const { env } = makeEnv({ kv: { aqi: JSON.stringify(old) } });
  const res = await withFetch(async () => new Response("down", { status: 503 }), () => get(env, "/api/aqi"));
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.updated, old.updated);
  assert.equal(body.stations[0].aqi, 40);
});
