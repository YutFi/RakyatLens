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
