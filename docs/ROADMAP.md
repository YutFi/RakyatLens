# RakyatLens: Roadmap

One stage at a time; the app keeps working after each. Details and risks per stage are in AUDIT.md section 6.
Owner decisions so far (2026-12-09): import the original with full history and credit it; keep the old dashboard as an optional Explorer inside Discover; enable only the core collectors and leave the rest switched off; use Cloudflare's free `workers.dev` address first; the Worker `run_worker_first` and caching changes are approved.

| Stage | Scope | Status |
|---|---|---|
| 1 Audit | Read the repository, tests, workflows, Worker, PWA; list risks and free-tier limits | Done (AUDIT.md) |
| 2A Foundation: repository | Import source with history on `main`, `staging` branch, new KV namespace and Worker name, remove the original owner's identifiers, credits and licence notice, Worker path list and Cache API, `requirements.txt`, disable non-core collectors | In progress (separate thread) |
| 2B Foundation: identity and docs | Logo, icons, design tokens and components, style guide, the six documentation files | In progress, this branch (see CHANGELOG.md) |
| 3A Frontend shell, Home, Settings | Router, four tabs, data layer with provenance and status, EN/BM, theme and simple look, empty and unavailable states, Explorer link, Home and Settings screens | Done on this branch (see CHANGELOG.md) |
| 3B Living and Discover | Replace the two placeholder screens (`rl/views/soon.js`) | Both screens done (see CHANGELOG.md) |
| 4 Everyday features | Fuel (both prices), grocery (dated, located), CPI and inflation, weather, calculators, My Area | Not started |
| 5 Explain and compare | Explain This, Ask RakyatLens (rule-based), state comparisons, sharing | Ask, comparisons, sharing and My Area ordering done (see CHANGELOG.md); Explain This cards already exist per card |
| 6 PWA and quality | Manifest with maskable icon, update prompt, saved-data rule (needs approval), accessibility, performance, language and phone testing | Done in a headless browser; real-phone checks remain (see QUALITY.md) |
| 7 Final verification | Every flow, every enabled collector against the new KV, service-worker update test, deployment checklist | Done except what could not be tested from the sandbox (live site, real phones, native BM review): see VERIFICATION.md |

## What stage 2B leaves for later steps

- Done in Stage 3A: the new icons, manifest and service worker precache are wired to the new shell. Still to do: the old `icons/` folder and `public/og-image.png` are only used by the explorer page; replace them there when the explorer is restyled or retired.
- Bahasa Melayu wording in the style guide and the BM tagline are proposals; a native speaker should review them.
- Replace the old social image and the old `icons/` folder once the new ones are wired in.
- Contrast was checked from colour values; real-device checks (iOS Safari, low-end Android, with and without blur) happen in Stage 6.

## Decided but not scheduled

Web Push notifications (needs a subscription store and KV writes, and on iOS only works for an installed app), news radar, rapid-bus alerts, flights, highway traffic, election data, household expense estimates (needs a verified benchmark dataset), a custom domain (costs money).

## Open questions for the owner

1. Approve the "saved data when offline" rule before Stage 6 (it reverses an original design decision). Stage 3A already keeps a labelled last-good copy of each Home figure in the browser (not in the service worker) and uses it only when the network fails; say if that should be removed.
2. Confirm the BM tagline and tab names after review by a Malay speaker.
3. Holiday data: replace the third-party service with an official dataset or a static list.
