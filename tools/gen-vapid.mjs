#!/usr/bin/env node
// Makes the one secret that alerts need: a VAPID key pair (the Worker's identity towards Google's, Apple's and Mozilla's push
// services). Needs only Node 18 or newer. Nothing is written to disk and nothing is sent anywhere.
//
//   node tools/gen-vapid.mjs
//
// Then put the printed line in Cloudflare as a SECRET named VAPID_KEYS (steps are printed below, and in docs/ALERTS.md).
// Never commit it, paste it in a chat or an issue, or put it in wrangler.jsonc: whoever holds it can send alerts as RakyatLens.
// Run it once. Making a new pair later makes every phone's existing alert registration stop working until its owner opens the
// app again (the app notices and registers again by itself).
import { webcrypto } from "node:crypto";

const pair = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const jwk = await webcrypto.subtle.exportKey("jwk", pair.privateKey);
const secret = JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d });

console.log(`
Your VAPID secret (one line, keep it private):

${secret}

Put it in Cloudflare (pick one way):

  A. Dashboard
     Workers & Pages > rakyatlens > Settings > Variables and Secrets > Add
     Type: Secret   Name: VAPID_KEYS   Value: the line above   > Deploy
     (Do the same on rakyatlens-staging only if you want to try alerts on the staging site; the cron runs on production only.)

  B. Command line, from this repo
     npx wrangler secret put VAPID_KEYS
     (paste the line, press Enter)

Then check: open https://<your-site>/api/push/key. It should show {"publicKey":"B..."} instead of push_not_configured.
`);
