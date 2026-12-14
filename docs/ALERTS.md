# Alerts and the setup guide

What a person gets: a short guide after the splash screen (location, then notifications), and a notification when the Heads-up
card turns urgent for their state. Every notification says what it is about, for example
**"Flood alert: Selangor"** / *"River gauges in Selangor: 2 at Danger. Highest: Jambatan X, Sg. Klang (Klang), Danger. Do not cross
floodwater. Open the Heads-up card for details."*

Free, no account, no registration, no paid service. Plain HTML and JavaScript. The existing Worker and KV are used.

## What triggers an alert

The same rules that colour the Heads-up card (`public/rl/alerts.js`, shared by the page and the Worker):

| Alert | When | Title (English) |
|---|---|---|
| Flood | a JPS river gauge in the state is at Danger | Flood alert: {state} |
| Thunderstorm | the weather code for the state's capital is a thunderstorm | Thunderstorm alert: {state} |
| Rain | rain is falling now, or the chance today is 60% or more (the card turns red). Held back between 22:00 and 06:00 | Rain alert: {state} |
| Official warning | a MetMalaysia land warning in force whose text names the state | the warning's own title, e.g. Thunderstorm Warning: {state} |

Air quality never turns the card red, so it is not an alert. Each alert is sent once, then forgotten after six quiet hours, so a
gauge or a rain chance hovering on a threshold does not repeat. At most two notifications per state per check.

## How it works

```
GitHub Action (every 10 min) -> KV "flood"          MetMalaysia warnings   Open-Meteo
                                     \                     |                  /
                       Worker cron (every minute, production only)  src/alerts-cron.js
                         every 10th minute: DETECT  (shared rules) -> queue in KV "push:q"
                         every minute:      SEND    (a few devices per run) -> Google / Apple / Mozilla push service -> phone
phone: service worker (public/sw.js "push") shows the notification; a tap opens Home on the Heads-up card.
```

- **Subscriptions**: KV keys `push:s:<state>:<hash>`. Each holds the browser's push address, its two keys, the language, a time.
  No position, no name, no account. Deleted when the person turns alerts off, when "Clear my saved data" is used, or when the push
  service says the address is dead.
- **Encryption and identity**: RFC 8291 (aes128gcm) and RFC 8292 (VAPID) with Web Crypto, in `src/push.js`. One secret.
- **Fallback**: when the server has no keys, or the browser cannot push, notifications still work while the app is open
  (`public/rl/alerts-local.js`, every 10 minutes while the app is on screen). The guide and Settings say which mode is active.
- **Location**: the device position is read once, turned into a state on the device, and dropped. Only the state id is saved. With
  push on, the state id (not the position) is also kept on the server, because the server has to know whose alert to send.

## What you set up (once, about 5 minutes)

1. **Make the key.** On any computer with Node 18 or newer: `node tools/gen-vapid.mjs`. It prints one line. Nothing is saved or sent.
2. **Add it as a secret** named `VAPID_KEYS` on the production Worker: Cloudflare dashboard > Workers & Pages > `rakyatlens` >
   Settings > Variables and Secrets > Add > Type *Secret*. (Or `npx wrangler secret put VAPID_KEYS`.) Never commit it, never paste it in a chat.
   Optional: the same secret on `rakyatlens-staging` if you want to try alerts on the staging site. The cron runs on production only.
3. **Deploy** (merge staging to main as usual). Cloudflare creates the cron trigger from `wrangler.jsonc`
   (`"triggers": { "crons": ["* * * * *"] }`). Until the secret exists the job does nothing.
4. **Check the server**: open `https://<your-site>/api/push/key`. It must show `{"publicKey":"B..."}`. `push_not_configured` means the secret is missing.
5. **Check on a phone** (the part only a real device can prove, see below): open the app, go through the guide, then
   Settings > Alerts > **Send a test alert**. It is pushed by the server, so seeing it on the lock screen proves the whole path.
6. **Check the cron**: dashboard > `rakyatlens` > Observability > Logs. A line starting `alerts {` appears whenever something was queued or sent.

## Free plan limits this is built around (Cloudflare, December 2026)

| Limit | Value | What this does |
|---|---|---|
| CPU per cron run | 10 ms | sends to 6 devices a run (3 in a run that also reads the feeds); about 0.7 ms of CPU each when measured in Node |
| Subrequests per run | 50 (KV calls count) | about 10 for detect, plus one per device |
| KV writes per day | 1,000 | a write only for a new alert, a changed queue, a new or moved device |
| KV reads per day | 100,000 | about 1,500 a day while idle (one read of the queue a minute) |
| Cron triggers per account | 5 | uses 1 |

So a free account delivers to about 360 devices an hour. A list longer than that is simply sent over several minutes. If a run is cut
off for using too much CPU, the same devices are tried again a minute later; that is harmless, because a notification's tag is the
alert, so the phone shows it once. On a paid plan set `PUSH_BATCH` (a variable) to a larger number.
**The CPU figure is the one thing to watch**: Node timing is a proxy, not the Workers runtime. If the logs show "exceeded CPU", lower
`PUSH_BATCH` to 3.

## Platforms

| | Works | Needs |
|---|---|---|
| Android Chrome, Edge, Samsung Internet, Firefox | in a browser tab and when installed | notification permission from a tap (the guide does this) |
| Desktop Chrome, Edge, Firefox, Safari 16+ | yes | same |
| iPhone and iPad, iOS 16.4 or later | **only when added to the Home Screen** | Share > Add to Home Screen, then open it from there; the guide shows the three taps. In a Safari tab there is no Notification and no push at all |
| Brave on Android | only if "Use Google Services for push messaging" is on in Brave settings | |

The Home Screen app on iPhone keeps its own copy of the saved settings, so it asks for location and alerts again. That is expected.

## What was tested, and what was not

Tested here, all passing (`tests/worker_push.test.mjs`, `tests/rl_alerts.test.mjs`, `tests/e2e/setup.e2e.mjs`):
- The encryption reproduces the exact RFC 8291 example, and messages decrypt on a separate implementation (`node:crypto`).
- The VAPID token verifies with the published public key.
- Cron: detection, queue, batching, one send per alert, dead devices removed, a failing push service does not stop the others, stale or missing feeds make no alert.
- Browser (Chromium with real service worker and real notification permission): the guide after the splash, location, state picker, notifications, the result screens (push, only-while-open, blocked, dismissed), iPhone tab and Home Screen cases (by emulation), Bahasa Melayu, Settings card, a push delivered to the service worker and shown, the page-open fallback raising a real notification.

**Not tested, because it cannot be from a server or a test browser:**
- That Google's, Apple's or Mozilla's push service accepts our messages and delivers them to a phone. (Tests use a fake push service; the message format is the standard one and the encryption matches the RFC.)
- How iOS and Android draw the permission prompts, and the iPhone Add to Home Screen steps on a real iPhone.
- The Workers runtime CPU time for a run (measured in Node only).
- Bahasa Melayu wording has not had a native review (same as the rest of the BM text).

Real-device checklist for you: (1) Android Chrome in a tab: guide, allow, test alert. (2) Android installed app. (3) iPhone Safari tab: you see the install step. (4) iPhone Home Screen app: guide, allow, test alert, lock the phone, send another test. (5) Turn alerts off in Settings and confirm the test no longer arrives.

## Turning it off

Settings > Alerts > Turn off alerts (per device). To stop the whole feature: delete the `VAPID_KEYS` secret; the cron then does nothing and the guide
falls back to "alerts while the app is open".
