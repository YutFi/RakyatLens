# RakyatLens: Roadmap

One stage at a time; the app keeps working after each. Details and risks per stage are in AUDIT.md section 6.
Owner decisions so far (2026-12-09): import the original with full history and credit it; keep the old dashboard as an optional Explorer inside Discover; enable only the core collectors and leave the rest switched off; use Cloudflare's free `workers.dev` address first; the Worker `run_worker_first` and caching changes are approved.

| Stage | Scope | Status |
|---|---|---|
| 1 Audit | Read the repository, tests, workflows, Worker, PWA; list risks and free-tier limits | Done (AUDIT.md) |
| 2A Foundation: repository | Import source with history on `main`, `staging` branch, new KV namespace and Worker name, remove the original owner's identifiers, credits and licence notice, Worker path list and Cache API, `requirements.txt`, disable non-core collectors | In progress (separate thread) |
| 2B Foundation: identity and docs | Logo, icons, design tokens and components, style guide, the six documentation files | In progress, this branch (see CHANGELOG.md) |
| 3 Frontend shell | Router, four tabs, `data.js` with provenance and status, EN/BM switch, theme and simple-look switches, empty and unavailable states, Explorer link | Not started |
| 4 Everyday features | Fuel (both prices), grocery (dated, located), CPI and inflation, weather, calculators, My Area | Not started |
| 5 Explain and compare | Explain This, Ask RakyatLens (rule-based), state comparisons, sharing | Not started |
| 6 PWA and quality | Manifest with maskable icon, update prompt, saved-data rule (needs approval), accessibility, performance, language and phone testing | Not started |
| 7 Final verification | Every flow, every enabled collector against the new KV, service-worker update test, deployment checklist | Not started |

## What stage 2B leaves for later steps

- (Done in the icon-wiring PR: icons, favicon, social card, manifest and head metadata are wired; service worker VERSION bumped to v92.) Still open from this item: the visible header text and install label in `index.html` and the cache prefix `mygov-`, which belong to Stage 3 and Stage 6. Original item: wire the new icons and manifest into the app: `public/brand/*` exists, but `manifest.webmanifest`, `index.html` meta tags and the service worker precache still point at the original icons. This touches files the import thread is changing, so it happens after both branches merge (Stage 2 wrap-up or start of Stage 3).
- Bahasa Melayu wording in the style guide and the BM tagline are proposals; a native speaker should review them.
- Replace the old social image and the old `icons/` folder once the new ones are wired in.
- Contrast was checked from colour values; real-device checks (iOS Safari, low-end Android, with and without blur) happen in Stage 6.

## Decided but not scheduled

Web Push notifications (needs a subscription store and KV writes, and on iOS only works for an installed app), news radar, rapid-bus alerts, flights, highway traffic, election data, household expense estimates (needs a verified benchmark dataset), a custom domain (costs money).

## Open questions for the owner

1. Approve the "saved data when offline" rule before Stage 6 (it reverses an original design decision).
2. Confirm the BM tagline and tab names after review by a Malay speaker.
3. Holiday data: replace the third-party service with an official dataset or a static list.
