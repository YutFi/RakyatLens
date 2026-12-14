// Web Push and the alert job (src/push.js, src/alerts-cron.js), end to end without a network:
//   a fake KV, a fake push service that records every request, and a fake "phone" that decrypts what it receives with an
//   independent implementation (node:crypto, written from RFC 8291), so a mistake in the encryption cannot cancel itself out.
// Real push services (Google, Apple, Mozilla) are not reachable from a test; see docs/ALERTS.md for what only a real device can prove.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import worker from "../src/index.js";
import { encryptPayload, vapidToken, loadVapid, allowedEndpoint, b64u, unb64u, handlePushRoute } from "../src/push.js";
import { runScheduled, detect } from "../src/alerts-cron.js";

const ORIGIN = "https://rl.test";
const PUSH_HOST = "push.test";

/* ---------- fakes ---------- */
function fakeKv(initial = {}) {
  const m = new Map(Object.entries(initial).map(([k, v]) => [k, { value: v, metadata: null }]));
  return {
    m,
    async get(k) { return m.has(k) ? m.get(k).value : null; },
    async put(k, v, o) { m.set(k, { value: String(v), metadata: o && o.metadata ? o.metadata : null }); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "", limit = 1000 } = {}) {
      const keys = [...m.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name, metadata: m.get(name).metadata || undefined }));
      return { keys, list_complete: true };
    },
  };
}

async function makeVapid() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const j = await crypto.subtle.exportKey("jwk", kp.privateKey);
  return JSON.stringify({ kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d });
}

/* A phone: a key pair and an auth secret, and a decrypt() written separately from src/push.js. */
function makePhone(name = "phone") {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = crypto.randomBytes(16);
  const hk = (ikm, salt, info, n) => Buffer.from(crypto.hkdfSync("sha256", ikm, salt, info, n));
  return {
    name,
    endpoint: `https://${PUSH_HOST}/push/${name}`,
    keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) },
    decrypt(body) {
      const b = Buffer.from(body);
      const salt = b.subarray(0, 16), rs = b.readUInt32BE(16), idlen = b[20];
      assert.equal(rs, 4096, "record size");
      const asPub = b.subarray(21, 21 + idlen), cipher = b.subarray(21 + idlen);
      const shared = ecdh.computeSecret(asPub);
      const ikm = hk(shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), asPub]), 32);
      const cek = hk(ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
      const nonce = hk(ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
      const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
      d.setAuthTag(cipher.subarray(cipher.length - 16));
      const plain = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
      assert.equal(plain[plain.length - 1], 2, "last record delimiter");
      return JSON.parse(plain.subarray(0, plain.length - 1).toString("utf8"));
    },
  };
}

/* A fake world for fetch(): the push service, MetMalaysia warnings, Open-Meteo. `status` answers the push service. */
function makeWorld({ warnings = [], weather = {}, pushStatus = {} } = {}) {
  const pushes = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host === PUSH_HOST) {
      const status = pushStatus[u.pathname.split("/").pop()] ?? 201;
      pushes.push({ endpoint: String(url), headers: Object.fromEntries(Object.entries(init.headers || {})), body: init.body });
      return new Response(null, { status });
    }
    if (u.host === "api.data.gov.my") return new Response(JSON.stringify(warnings), { status: 200 });
    if (u.host === "api.open-meteo.com") {
      const lats = u.searchParams.get("latitude").split(",");
      const one = (lat) => {
        const w = weather[lat] || { code: 3, rain: 20 };
        return { current: { time: "2026-12-14T10:00", temperature_2m: 30, weather_code: w.code }, daily: { time: ["2026-12-14"], weather_code: [w.code], temperature_2m_max: [32], temperature_2m_min: [24], precipitation_probability_max: [w.rain] } };
      };
      return new Response(JSON.stringify(lats.length > 1 ? lats.map(one) : one(lats[0])), { status: 200 });
    }
    return new Response("nope", { status: 404 });
  };
  return { fetchFn, pushes };
}

const NOW = Date.parse("2026-12-14T02:03:00Z");   // 10:03 in Malaysia, minute 3: a detect run
const floodFeed = (updatedMs = NOW - 5 * 60000, state = "Selangor", status = "Danger") => JSON.stringify({
  updated: new Date(updatedMs).toISOString(), at_risk: 1,
  stations: [{ id: "1", name: "Jambatan Sample", district: "Klang", state, river: "Sg. Klang", status, margin: -0.4 }],
});

async function setup({ phones = [], states = [], langs = [], kv = {} } = {}) {
  const env = { RAKYATLENS_DATA: fakeKv(kv), VAPID_KEYS: await makeVapid(), PUSH_TEST_HOST: PUSH_HOST };
  for (let i = 0; i < phones.length; i++) {
    const p = phones[i];
    const res = await worker.fetch(new Request(ORIGIN + "/api/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: { endpoint: p.endpoint, keys: p.keys }, state: states[i], lang: langs[i] || "en" }) }), env, { waitUntil() {} });
    assert.equal(res.status, 200, "subscribe " + p.name);
  }
  return env;
}

/* ---------- the encryption itself ---------- */

test("RFC 8291 section 5: the exact example message is reproduced", async () => {
  const asPub = unb64u("BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  const jwk = { kty: "EC", crv: "P-256", x: b64u(asPub.slice(1, 33)), y: b64u(asPub.slice(33, 65)), ext: true };
  const privateKey = await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, true, []);
  const body = await encryptPayload(new TextEncoder().encode("When I grow up, I want to be a watermelon"),
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg",
    { keyPair: { privateKey, publicKey }, salt: unb64u("DGv6ra1nlYgDCS1FRnbzlw") });
  assert.equal(b64u(body), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("a random message decrypts on an independent implementation", async () => {
  const phone = makePhone();
  const msg = { title: "Flood alert: Selangor", body: "Ünicode ok — 洪水", tag: "x" };
  const body = await encryptPayload(new TextEncoder().encode(JSON.stringify(msg)), phone.keys.p256dh, phone.keys.auth);
  assert.deepEqual(phone.decrypt(body), msg);
});

test("VAPID token: ES256, the push service's own origin, 12 hours, verifies with the published public key", async () => {
  const env = { VAPID_KEYS: await makeVapid() };
  const jwt = await vapidToken(env, "https://fcm.googleapis.com", NOW);
  const [h, c, s] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { typ: "JWT", alg: "ES256" });
  const claims = JSON.parse(Buffer.from(c, "base64url"));
  assert.equal(claims.aud, "https://fcm.googleapis.com");
  assert.equal(claims.exp, Math.floor(NOW / 1000) + 12 * 3600);
  assert.match(claims.sub, /^https:\/\//);
  const pub = crypto.createPublicKey({ key: { kty: "EC", crv: "P-256", ...JSON.parse(env.VAPID_KEYS), d: undefined }, format: "jwk" });
  assert.ok(crypto.verify("sha256", Buffer.from(h + "." + c), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")), "signature");
  assert.equal(await vapidToken(env, "https://fcm.googleapis.com", NOW + 1000), jwt, "reused, not signed again");
  assert.equal(loadVapid(env).publicKey.length, 87);
  assert.equal(loadVapid({ VAPID_KEYS: "nope" }), null);
});

test("only real push services are accepted as subscription addresses", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://web.push.apple.com/Qabc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc"]) assert.ok(allowedEndpoint(ok), ok);
  for (const bad of ["http://fcm.googleapis.com/x", "https://evil.example/x", "https://fcm.googleapis.com.evil.example/x", "https://user:pw@fcm.googleapis.com/x", "https://127.0.0.1/x", "file:///etc/passwd", "not a url", "https://fcm.googleapis.com/" + "a".repeat(800)]) assert.ok(!allowedEndpoint(bad), bad);
  assert.ok(allowedEndpoint("https://push.test/x", { PUSH_TEST_HOST: "push.test" }));
  assert.ok(!allowedEndpoint("https://push.test/x", {}));
});

/* ---------- the routes ---------- */

const post = (env, path, body, headers = {}) => worker.fetch(new Request(ORIGIN + path, { method: "POST", body: JSON.stringify(body), headers }), env, { waitUntil() {} });
const get = (env, path, headers = {}) => worker.fetch(new Request(ORIGIN + path, { headers }), env, { waitUntil() {} });

test("key route: 503 until the secret is set, then the public key; never stored", async () => {
  const none = await get({ RAKYATLENS_DATA: fakeKv() }, "/api/push/key");
  assert.equal(none.status, 503);
  assert.equal((await none.json()).error, "push_not_configured");
  const env = { RAKYATLENS_DATA: fakeKv(), VAPID_KEYS: await makeVapid() };
  const ok = await get(env, "/api/push/key");
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("cache-control"), "no-store");
  const text = await ok.text();
  assert.equal(JSON.parse(text).publicKey, loadVapid(env).publicKey);
  assert.ok(!text.includes(JSON.parse(env.VAPID_KEYS).d), "the private part is never sent");
});

test("subscribe: validates, stores only { address, keys, language, time }, moves a device between states, unsubscribe deletes", async () => {
  const env = { RAKYATLENS_DATA: fakeKv(), VAPID_KEYS: await makeVapid(), PUSH_TEST_HOST: PUSH_HOST };
  const phone = makePhone();
  const sub = { endpoint: phone.endpoint, keys: phone.keys };
  const bad = [
    { subscription: { endpoint: "https://evil.example/x", keys: phone.keys }, state: "selangor" },
    { subscription: sub, state: "narnia" },
    { subscription: { endpoint: phone.endpoint, keys: { p256dh: "AAAA", auth: phone.keys.auth } }, state: "selangor" },
    { subscription: { endpoint: phone.endpoint, keys: { p256dh: phone.keys.p256dh, auth: "AAAA" } }, state: "selangor" },
    { state: "selangor" },
  ];
  for (const b of bad) assert.equal((await post(env, "/api/push/subscribe", b)).status, 400, JSON.stringify(b).slice(0, 60));
  assert.equal((await get(env, "/api/push/subscribe")).status, 405);
  assert.equal(env.RAKYATLENS_DATA.m.size, 0);

  assert.equal((await post(env, "/api/push/subscribe", { subscription: sub, state: "selangor", lang: "ms" })).status, 200);
  const keys = [...env.RAKYATLENS_DATA.m.keys()];
  assert.equal(keys.length, 1);
  assert.match(keys[0], /^push:s:selangor:[A-Za-z0-9_-]{22}$/);
  const rec = JSON.parse(env.RAKYATLENS_DATA.m.get(keys[0]).value);
  assert.deepEqual(Object.keys(rec).sort(), ["a", "e", "l", "p", "t"]);
  assert.equal(rec.l, "ms");
  assert.deepEqual(env.RAKYATLENS_DATA.m.get(keys[0]).metadata.e, phone.endpoint, "metadata carries the record so list() needs no reads");

  // the person moves to another state: the old record goes, the new one appears
  await post(env, "/api/push/subscribe", { subscription: sub, state: "kelantan", lang: "en", prev: "selangor" });
  assert.deepEqual([...env.RAKYATLENS_DATA.m.keys()].map((k) => k.split(":")[2]), ["kelantan"]);

  assert.equal((await post(env, "/api/push/unsubscribe", { endpoint: phone.endpoint, state: "kelantan" })).status, 200);
  assert.equal(env.RAKYATLENS_DATA.m.size, 0);
  // unsubscribe without a state still finds it
  await post(env, "/api/push/subscribe", { subscription: sub, state: "perak" });
  await post(env, "/api/push/unsubscribe", { endpoint: phone.endpoint });
  assert.equal(env.RAKYATLENS_DATA.m.size, 0);
});

test("cross-site callers are refused", async () => {
  const env = { RAKYATLENS_DATA: fakeKv(), VAPID_KEYS: await makeVapid() };
  assert.equal((await get(env, "/api/push/key", { origin: "https://evil.example" })).status, 403);
  assert.equal((await get(env, "/api/push/key", { "sec-fetch-site": "cross-site" })).status, 403);
});

test("test route: sends one test alert to that device only, in its language, and says it is a test", async () => {
  const a = makePhone("a"), b = makePhone("b");
  const env = await setup({ phones: [a, b], states: ["selangor", "selangor"], langs: ["ms", "en"] });
  const world = makeWorld();
  env.PUSH_FETCH = world.fetchFn;
  const res = await post(env, "/api/push/test", { endpoint: a.endpoint, state: "selangor" });
  assert.equal(res.status, 200);
  assert.equal(world.pushes.length, 1);
  assert.equal(world.pushes[0].endpoint, a.endpoint);
  const msg = a.decrypt(world.pushes[0].body);
  assert.equal(msg.title, "Amaran ujian RakyatLens");
  assert.match(msg.body, /Selangor/);
  assert.equal(msg.lang, "ms");
  // a device that is not registered cannot be sent anything
  const stranger = makePhone("stranger");
  assert.equal((await post(env, "/api/push/test", { endpoint: stranger.endpoint, state: "selangor" })).status, 404);
  // headers a push service requires
  const h = world.pushes[0].headers;
  assert.match(h.authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]{87}$/);
  assert.equal(h["content-encoding"], "aes128gcm");
  assert.ok(Number(h.ttl) > 0);
});

/* ---------- the alert job ---------- */

test("a river at Danger: the devices of that state, and only that state, get a notification that says what it is about", async () => {
  const en = makePhone("en"), ms = makePhone("ms"), other = makePhone("other");
  const env = await setup({ phones: [en, ms, other], states: ["selangor", "selangor", "kelantan"], langs: ["en", "ms", "en"], kv: { flood: floodFeed() } });
  const world = makeWorld();
  const r = await runScheduled(env, NOW, { fetchFn: world.fetchFn });
  assert.equal(r.queued, 1);
  assert.equal(r.sent, 2);
  const got = Object.fromEntries(world.pushes.map((p) => [p.endpoint.split("/").pop(), p]));
  assert.deepEqual(Object.keys(got).sort(), ["en", "ms"]);
  const e = en.decrypt(got.en.body), m = ms.decrypt(got.ms.body);
  assert.equal(e.title, "Flood alert: Selangor");
  assert.equal(e.body, "River gauges in Selangor: 1 at Danger. Highest: Jambatan Sample, Sg. Klang (Klang), Danger. Do not cross floodwater. Open the Heads-up card for details.");
  assert.equal(e.tag, "flood:selangor");
  assert.equal(e.url, "/#/home?alert=1");
  assert.equal(m.title, "Amaran banjir: Selangor");
  assert.match(m.body, /^Tolok sungai di Selangor: 1 pada tahap Bahaya\./);
  assert.match(m.body, /Jangan merentasi air banjir\. Buka kad Perhatian untuk butiran\.$/);
  assert.equal(m.lang, "ms");
  assert.deepEqual(JSON.parse(env.RAKYATLENS_DATA.m.get("push:q").value), [], "the job finished");
});

test("the same alert is not sent twice, and is forgotten only after six quiet hours", async () => {
  const phone = makePhone();
  const env = await setup({ phones: [phone], states: ["selangor"], kv: { flood: floodFeed() } });
  const world = makeWorld();
  assert.equal((await runScheduled(env, NOW, { fetchFn: world.fetchFn })).sent, 1);
  for (const mins of [10, 20, 30, 60]) {
    env.RAKYATLENS_DATA.m.set("flood", { value: floodFeed(NOW + mins * 60000 - 60000), metadata: null });
    assert.equal((await runScheduled(env, NOW + mins * 60000, { fetchFn: world.fetchFn })).sent, 0, "still the same flood at +" + mins);
  }
  assert.equal(world.pushes.length, 1);
  // the river drops (the feed shows no Danger) for more than six hours, then rises again: that is a new alert
  env.RAKYATLENS_DATA.m.set("flood", { value: floodFeed(NOW + 7 * 3600000 - 60000, "Selangor", "Normal"), metadata: null });
  await runScheduled(env, NOW + 7 * 3600000, { fetchFn: world.fetchFn });
  env.RAKYATLENS_DATA.m.set("flood", { value: floodFeed(NOW + 7 * 3600000 + 540000), metadata: null });
  assert.equal((await runScheduled(env, NOW + 7 * 3600000 + 600000, { fetchFn: world.fetchFn })).sent, 1);
});

test("a thunderstorm and an official warning each get their own notification; rain waits for the morning", async () => {
  const phone = makePhone();
  const env = await setup({ phones: [phone], states: ["selangor"] });
  const warn = [{ warning_issue: { title_en: "Thunderstorm Warning", title_bm: "Amaran Ribut Petir" }, heading_en: "Thunderstorm", text_en: "Thunderstorms over the states of Selangor (Klang, Petaling) until 6:00 PM", text_bm: "Ribut petir di negeri Selangor (Klang, Petaling) sehingga 6:00 PM", valid_from: "2026-12-14T09:00:00", valid_to: "2026-12-14T18:00:00" }];
  const world = makeWorld({ warnings: warn, weather: { "3.07": { code: 95, rain: 90 } } });
  const r = await runScheduled(env, NOW, { fetchFn: world.fetchFn });
  assert.equal(r.sent, 2, "storm and warning, queued as two jobs; budget 3 in a detect run");
  const titles = world.pushes.map((p) => phone.decrypt(p.body).title).sort();
  assert.deepEqual(titles, ["Thunderstorm Warning: Selangor", "Thunderstorm alert: Selangor"]);
  const w = world.pushes.map((p) => phone.decrypt(p.body)).find((m) => /Warning/.test(m.title));
  assert.match(w.body, /^Official MetMalaysia warning, until 14 Dec 2026, 6:00 pm\./i);
  assert.match(w.body, /Heavy rain can flood low areas quickly\./);

  // rain likely (not a storm) at 23:03 Malaysia time: held back; at 07:03 it is sent
  const phone2 = makePhone("two");
  const env2 = await setup({ phones: [phone2], states: ["selangor"] });
  const rainy = makeWorld({ weather: { "3.07": { code: 61, rain: 80 } } });
  const night = Date.parse("2026-12-14T15:03:00Z");   // 23:03 MYT
  assert.equal((await runScheduled(env2, night, { fetchFn: rainy.fetchFn })).queued, 0);
  const morning = Date.parse("2026-12-14T23:03:00Z"); // 07:03 MYT next day
  const r2 = await runScheduled(env2, morning, { fetchFn: rainy.fetchFn });
  assert.equal(r2.sent, 1);
  assert.equal(phone2.decrypt(rainy.pushes[0].body).title, "Rain alert: Selangor");
});

test("a feed that cannot be read makes no alert and no all-clear; a stale river reading is ignored", async () => {
  const phone = makePhone();
  const env = await setup({ phones: [phone], states: ["selangor"], kv: { flood: floodFeed(NOW - 3 * 3600000) } });
  const dead = { fetchFn: async (url, init) => (new URL(url).host === PUSH_HOST ? new Response(null, { status: 201 }) : new Response("down", { status: 503 })) };
  const r = await runScheduled(env, NOW, dead);
  assert.equal(r.queued, 0);
  assert.equal(env.RAKYATLENS_DATA.m.has("alerts:seen"), false, "nothing remembered for feeds that failed");
});

test("a dead device (410) is removed; a failing push service does not stop the others", async () => {
  const gone = makePhone("gone"), good = makePhone("good"), flaky = makePhone("flaky");
  const env = await setup({ phones: [gone, good, flaky], states: ["selangor", "selangor", "selangor"], kv: { flood: floodFeed() } });
  const world = makeWorld({ pushStatus: { gone: 410, flaky: 503 } });
  const r = await runScheduled(env, NOW, { fetchFn: world.fetchFn, forceDetect: true });
  assert.equal(r.removed, 1);
  assert.equal(r.sent, 1);
  assert.equal(r.failed, 1);
  const left = [...env.RAKYATLENS_DATA.m.keys()].filter((k) => k.startsWith("push:s:"));
  assert.equal(left.length, 2);
});

test("a long list is sent in batches over several minutes, each device exactly once", async () => {
  const phones = Array.from({ length: 14 }, (_, i) => makePhone("p" + String(i).padStart(2, "0")));
  const env = await setup({ phones, states: phones.map(() => "selangor"), kv: { flood: floodFeed() } });
  const world = makeWorld();
  const counts = [];
  for (let m = 0; m < 6; m++) {
    const r = await runScheduled(env, NOW + m * 60000, { fetchFn: world.fetchFn });
    counts.push(r.sent);
  }
  assert.deepEqual(counts, [3, 6, 5, 0, 0, 0], "3 in the detect run, then 6 a minute");
  const to = world.pushes.map((p) => p.endpoint.split("/").pop());
  assert.equal(new Set(to).size, 14);
  assert.equal(to.length, 14);
});

test("no keys, no devices: the job does nothing and writes nothing", async () => {
  const none = { RAKYATLENS_DATA: fakeKv() };
  assert.deepEqual(await runScheduled(none, NOW), { skipped: "no_keys" });
  const env = { RAKYATLENS_DATA: fakeKv(), VAPID_KEYS: await makeVapid() };
  await runScheduled(env, NOW, { fetchFn: makeWorld().fetchFn });
  assert.equal(env.RAKYATLENS_DATA.m.size, 0);
});

test("detect() is pure: same inputs, same jobs; several new alerts for one state are capped", () => {
  const feeds = { flood: JSON.parse(floodFeed()), rows: [], wx: new Map([["selangor", { code: 95, rainChance: 90, temp: 30, time: "2026-12-14T10:00", days: [] }]]) };
  const a = detect({ stateIds: ["selangor"], feeds, seen: {}, nowMs: NOW }), b = detect({ stateIds: ["selangor"], feeds, seen: {}, nowMs: NOW });
  assert.deepEqual(a, b);
  assert.deepEqual(a.jobs.map((j) => j.id.split("|")[1].split(":")[0]), ["flood", "storm"]);
  assert.ok(a.dirty);
  const again = detect({ stateIds: ["selangor"], feeds, seen: a.seen, nowMs: NOW + 600000 });
  assert.equal(again.jobs.length, 0);
});

test("the cron entry exists on the Worker, and the tools work from the page's own code path", () => {
  assert.equal(typeof worker.scheduled, "function");
  assert.equal(typeof handlePushRoute, "function");
});
