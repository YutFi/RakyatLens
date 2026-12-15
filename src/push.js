/* Web Push for RakyatLens alerts: the protocol pieces and the three small API routes.
 *
 * No library, no paid service, no account: it is plain Web Crypto, which every Worker has.
 *   - VAPID (RFC 8292): the Worker proves who it is to Google's, Apple's and Mozilla's push services with a signed token
 *     made from one private key (the secret VAPID_KEYS, made once by tools/gen-vapid.mjs).
 *   - Message encryption (RFC 8291, "aes128gcm"): each message is encrypted for one device, so the push service only ever
 *     carries ciphertext.
 *   - Subscriptions live in KV, one key per device: push:s:<state id>:<hash of the push address>. The value (and the key's
 *     metadata, which a list() returns without a read per device) holds { e: address, p: p256dh, a: auth, l: language, t: when }.
 *     That is all the server knows about a device: no position, no name, no account.
 *
 * Routes (all same-origin only, rate limited by guard() in index.js):
 *   GET  /api/push/key          -> { publicKey }        (503 push_not_configured until VAPID_KEYS is set)
 *   POST /api/push/subscribe    -> { ok }               body { subscription, state, lang, prev? }
 *   POST /api/push/unsubscribe  -> { ok }               body { endpoint, state? }
 *   POST /api/push/test         -> { ok }               body { endpoint, state }: sends one test alert to that device
 *
 * Free-plan numbers this is built around (Cloudflare, December 2026): 10 ms CPU and 50 subrequests per invocation,
 * 1,000 KV writes and 100,000 KV reads a day. tools and docs/ALERTS.md explain the budget. */
import { STATES } from "../public/rl/areas.js";
import { testText } from "../public/rl/alerts.js";
import glanceEn from "../public/rl/i18n/glance.en.js";
import glanceMs from "../public/rl/i18n/glance.ms.js";
import alertsEn from "../public/rl/i18n/alerts.en.js";
import alertsMs from "../public/rl/i18n/alerts.ms.js";

export const DICTS = { en: { ...glanceEn, ...alertsEn }, ms: { ...glanceMs, ...alertsMs } };
const STATE_IDS = new Set(STATES.map((s) => s.id));
export const isState = (s) => typeof s === "string" && STATE_IDS.has(s);

const enc = new TextEncoder();
const subtle = () => crypto.subtle;

/* ---------- base64url and bytes ---------- */
export const b64u = (buf) => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (s) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(String(s).replace(/-/g, "+").replace(/_/g, "/") + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

/* ---------- VAPID (RFC 8292) ---------- */

/* VAPID_KEYS is the private key as a JWK (JSON): { kty, crv, x, y, d }. The public key the browsers need is derived from it,
 * so there is exactly one secret to set. Returns null when it is missing or malformed: alerts then stay off, nothing breaks. */
export function loadVapid(env) {
  try {
    const jwk = typeof env.VAPID_KEYS === "string" ? JSON.parse(env.VAPID_KEYS) : env.VAPID_KEYS;
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y || !jwk.d) return null;
    return { jwk: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d }, publicKey: b64u(concat(Uint8Array.of(4), unb64u(jwk.x), unb64u(jwk.y))) };
  } catch { return null; }
}

const keyCache = new Map();     // d -> CryptoKey (per isolate)
const tokenCache = new Map();   // audience -> { jwt, exp }

async function signingKey(vapid) {
  if (!keyCache.has(vapid.jwk.d)) keyCache.set(vapid.jwk.d, await subtle().importKey("jwk", { ...vapid.jwk, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]));
  return keyCache.get(vapid.jwk.d);
}

/* A signed token for one push service (its origin), valid 12 h, reused until the last hour: signing costs CPU, so it is done
 * once per service per isolate, not once per device. */
export async function vapidToken(env, audience, nowMs = Date.now()) {
  const vapid = loadVapid(env);
  if (!vapid) return null;
  const hit = tokenCache.get(audience);
  if (hit && hit.exp - 3600 > nowMs / 1000) return hit.jwt;
  const exp = Math.floor(nowMs / 1000) + 12 * 3600;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: audience, exp, sub: env.VAPID_SUBJECT || env.SITE_URL || "https://rakyatlens.arifflutfi003.workers.dev" })));
  const sig = await subtle().sign({ name: "ECDSA", hash: "SHA-256" }, await signingKey(vapid), enc.encode(head + "." + claims));   // 64 bytes, r || s: what a JWT wants
  const jwt = head + "." + claims + "." + b64u(sig);
  tokenCache.set(audience, { jwt, exp });
  return jwt;
}

/* ---------- Message encryption (RFC 8291, aes128gcm) ---------- */

async function hkdf(ikm, salt, info, bytes) {
  const k = await subtle().importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

/* plain: Uint8Array; p256dh and auth: the device's keys (base64url). `fixed` is for tests only: a known sender key pair and salt. */
export async function encryptPayload(plain, p256dh, auth, fixed = null) {
  const uaPublic = unb64u(p256dh), authSecret = unb64u(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error("bad_subscription_keys");
  if (plain.length > 3000) throw new Error("payload_too_large");
  const as = fixed ? fixed.keyPair : await subtle().generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await subtle().exportKey("raw", as.publicKey));
  const uaKey = await subtle().importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await subtle().deriveBits({ name: "ECDH", public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(shared, authSecret, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = fixed ? fixed.salt : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await subtle().importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await subtle().encrypt({ name: "AES-GCM", iv: nonce }, key, concat(plain, Uint8Array.of(2))));   // 0x02: the last (only) record
  // header: salt (16) | record size (4, = 4096) | key id length (1) | key id (the sender's public key, 65)
  return concat(salt, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(asPublic.length), asPublic, cipher);
}

/* ---------- Sending ---------- */

/* Only the push services the browsers use. A subscription naming any other host is refused, so this route can never be used to
 * make the Worker post to an address of someone's choosing. PUSH_TEST_HOST (tests only) adds one more exact host. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export function allowedEndpoint(endpoint, env = {}) {
  try {
    const u = new URL(endpoint);
    if (endpoint.length > 700 || u.username || u.password) return false;
    if (env.PUSH_TEST_HOST && u.host === env.PUSH_TEST_HOST) return true;
    return u.protocol === "https:" && PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch { return false; }
}

/* One message to one device. sub: { e, p, a }. Resolves { status, gone }: gone means the push service says this address is dead
 * (404 or 410), so the record should be deleted. */
export async function sendPush(env, sub, message, { ttl = 6 * 3600, urgency = "high", fetchFn = fetch, nowMs = Date.now() } = {}) {
  const vapid = loadVapid(env);
  if (!vapid) return { status: 0, gone: false, error: "no_keys" };
  const jwt = await vapidToken(env, new URL(sub.e).origin, nowMs);
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), sub.p, sub.a);
  const res = await fetchFn(sub.e, {
    method: "POST",
    headers: {
      authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(ttl), urgency,
    },
    body,
  });
  if (res.body && res.body.cancel) res.body.cancel().catch(() => {});
  return { status: res.status, gone: res.status === 404 || res.status === 410 };
}

/* The JSON the service worker receives: it is shown as it is, so it already says what it is about, in the device's language. */
export const messageFor = (content, lang) => ({ title: content.title, body: content.body, tag: content.tag, lang, url: "/#/home?alert=1" });

/* ---------- Subscriptions in KV ---------- */

export const subPrefix = (state) => "push:s:" + state + ":";
export async function subKey(state, endpoint) {
  const d = new Uint8Array(await subtle().digest("SHA-256", enc.encode(endpoint)));
  return subPrefix(state) + b64u(d.slice(0, 16));
}
const compact = (sub) => ({ e: sub.e, p: sub.p, a: sub.a, l: sub.l, t: sub.t });

export async function putSub(env, state, sub) {
  const key = await subKey(state, sub.e);
  const v = JSON.stringify(compact(sub));
  // the metadata comes back with list() at no extra read; KV allows 1 KB of it, and a very long address just goes without
  await env.RAKYATLENS_DATA.put(key, v, v.length < 900 ? { metadata: compact(sub) } : undefined);
  return key;
}

/* Every subscription of one state (or all states): [{ key, state, sub }], sorted by key. A key whose metadata did not fit is read. */
export async function listSubs(env, state = null) {
  const out = [];
  let cursor;
  for (let page = 0; page < 3; page++) {
    const r = await env.RAKYATLENS_DATA.list({ prefix: state ? subPrefix(state) : "push:s:", cursor, limit: 1000 });
    for (const k of r.keys) {
      const st = k.name.split(":")[2];
      let sub = k.metadata && k.metadata.e ? k.metadata : null;
      if (!sub) { try { sub = JSON.parse(await env.RAKYATLENS_DATA.get(k.name)); } catch { sub = null; } }
      if (sub && sub.e && sub.p && sub.a && isState(st)) out.push({ key: k.name, state: st, sub });
    }
    if (r.list_complete) break;
    cursor = r.cursor;
  }
  return out.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/* ---------- Routes ---------- */

const NO_STORE = { "cache-control": "no-store" };
const reply = (json, body, status = 200) => json(body, status, NO_STORE);

async function readBody(request) {
  const text = await request.text();
  if (text.length > 4096) return null;
  try { const v = JSON.parse(text); return v && typeof v === "object" ? v : null; } catch { return null; }
}

const validKeys = (k) => {
  try { return unb64u(k.p256dh).length === 65 && unb64u(k.auth).length === 16; } catch { return false; }
};

/* Returns a Response for /api/push/*, or null when the path is not one of ours. `json` and `guard` come from index.js. */
export async function handlePushRoute(request, url, env, { json, guard }) {
  const path = url.pathname;
  if (!path.startsWith("/api/push/")) return null;
  const route = path.slice("/api/push/".length);
  const wantsPost = route !== "key";
  if (request.method !== (wantsPost ? "POST" : "GET")) return reply(json, { error: "method_not_allowed" }, 405);
  const denied = await guard(request, url, env);
  if (denied) return denied;
  const vapid = loadVapid(env);

  if (route === "key") return vapid ? reply(json, { publicKey: vapid.publicKey }) : reply(json, { error: "push_not_configured" }, 503);
  if (!["subscribe", "unsubscribe", "test"].includes(route)) return reply(json, { error: "not_found" }, 404);
  if (!vapid) return reply(json, { error: "push_not_configured" }, 503);
  const body = await readBody(request);
  if (!body) return reply(json, { error: "bad_request" }, 400);

  if (route === "subscribe") {
    const s = body.subscription, endpoint = s && s.endpoint, keys = s && s.keys;
    if (!isState(body.state) || !endpoint || !keys || !allowedEndpoint(endpoint, env) || !validKeys(keys)) return reply(json, { error: "bad_subscription" }, 400);
    const lang = body.lang === "ms" ? "ms" : "en";
    if (isState(body.prev) && body.prev !== body.state) await env.RAKYATLENS_DATA.delete(await subKey(body.prev, endpoint));   // moved to another state
    await putSub(env, body.state, { e: endpoint, p: keys.p256dh, a: keys.auth, l: lang, t: Date.now() });
    return reply(json, { ok: true });
  }

  if (route === "unsubscribe") {
    if (!body.endpoint || typeof body.endpoint !== "string" || body.endpoint.length > 700) return reply(json, { error: "bad_request" }, 400);
    const states = isState(body.state) ? [body.state] : [...STATE_IDS];
    await Promise.all(states.map(async (st) => env.RAKYATLENS_DATA.delete(await subKey(st, body.endpoint))));
    return reply(json, { ok: true });
  }

  // test: only a device that is already registered can be sent one, and only to itself
  if (!body.endpoint || !isState(body.state)) return reply(json, { error: "bad_request" }, 400);
  const key = await subKey(body.state, body.endpoint);
  let sub = null;
  try { sub = JSON.parse(await env.RAKYATLENS_DATA.get(key)); } catch { sub = null; }
  if (!sub || !sub.e) return reply(json, { error: "not_subscribed" }, 404);
  const lang = sub.l === "ms" ? "ms" : "en";
  const sent = await sendPush(env, sub, messageFor(testText("test", lang, DICTS[lang], body.state), lang), { ttl: 120, fetchFn: env.PUSH_FETCH || fetch });
  if (sent.gone) await env.RAKYATLENS_DATA.delete(key);
  return reply(json, { ok: sent.status >= 200 && sent.status < 300, status: sent.status }, sent.status >= 200 && sent.status < 300 ? 200 : 502);
}
