# RakyatLens: Architecture

Source of truth for how the app fits together. Sections marked **Planned** are not built yet. Findings about the
original code come from AUDIT.md (Stage 1); read that for evidence and line references.

## 1. Principles

- Keep what works. No migration to a framework, bundler or another host without a stated technical reason and the owner's approval.
- Plain HTML, CSS and JavaScript (native ES modules). No build step for source files.
- Free tiers only. Where a limit matters it is written down in section 7.
- The app keeps working after every stage.

## 2. Overview

```
GitHub Actions (cron)            Cloudflare (free plan)                     Browser (PWA)
---------------------            ----------------------                     -------------
tools/collect_*.py  --PUT-->     Workers KV  --read-->  Worker src/index.js --> public/ shell
 core collectors only                                    /api/*, data JSON,      RakyatLens app (public/rl/)
 (others disabled)                                       / (SEO splice)          Explorer (original dashboard)
                                 Static assets (public/)  <-- served without invoking the Worker
```

- **Collectors** (Python, scheduled in GitHub Actions) fetch open data, validate it, refuse stale or implausible results, and write one JSON document per dataset to Workers KV. They never commit data to git.
- **Worker** serves the static app, proxies a few APIs that browsers cannot call (geocoding User-Agent, GTFS redirect, blocked hosts), and serves each dataset from KV with a static copy in git as a cold-start fallback.
- **Browser app** reads those JSON files and APIs. All calculation (fuel cost, purchasing power) happens in the browser.

## 3. Repository layout

Existing (imported from `mfaizalzain/mygov`, behaviour unchanged): `src/index.js` (Worker), `tools/` (collectors and utilities), `.github/workflows/`, `public/app.js`, `public/styles.css`, `public/sw.js`, `public/*.json`, `tests/`.

Added by RakyatLens:

```
public/
  brand/                 logos, favicon, app icons (PNG), social card         (Stage 2, done)
  rl/
    tokens.css           design tokens: colour, type, space, glass, motion    (Stage 2, done)
    components.css       base + shared components                              (Stage 2, done)
    icons.svg            self-hosted Lucide subset (ISC licence)               (Stage 2, done)
    styleguide.html/.css/.js   live style guide, not linked from the app       (Stage 2, done)
    boot.js app.js app.css router.js store.js i18n.js i18n/{en,ms}.js format.js areas.js meta.js derive.js data.js weather.js ask.js ui.js version.js
                         views/{home,settings,soon}.js                                 (Stage 3A, done)
    ask.js ask-answer.js ask-view.js share-ui.js area-priority.js i18n/ask.{en,ms}.js      (Stage 5: Ask, sharing, My Area order)
    views/living.js living.css derive-living.js calc.js share.js i18n/living.{en,ms}.js   (Stage 3B, Living, done)
    views/discover.js, explain/                                                        (Planned)
tools/brand/             logo, icon, sprite and contrast scripts               (Stage 2, done)
docs/                    this documentation set
```

Shell layout (built in Stage 3A): the small `public/index.html` loads the RakyatLens app; the original dashboard is `public/explorer.html`, served at `/explorer`, linked from Settings and Discover. Both shells use the same data files and Worker routes, so no collector change is needed for the redesign. The cost is that two bundles live in the repo and the service worker precache grows.

## 4. Data flow and the data contract (built in Stage 3A for fuel, inflation, jobs, holidays, weather, districts)

Every figure in the new app comes through one function in `rl/data.js` that returns:

```
{ value, meta, status }
meta   = { source, sourceUrl, licence, updated, period, coverage, measures }
status = "live" | "latest" | "historical" | "estimate" | "warning" | "unavailable"
```

- `meta` for each dataset lives in one registry (`rl/meta.js`), which also feeds the Data sources page in Settings and DATA_SOURCES.md.
- `data.js` compares each dataset's `generated`/`asOf` with a maximum age. Data older than its limit is labelled historical or hidden; the August 2026 cold-start JSON in git must never render as current.
- A failed fetch returns `status: "unavailable"` and the UI shows an honest empty state, never a placeholder number.
- Implemented in `rl/data.js` (network, saving, status), `rl/derive.js` (pure rules, tested) and `rl/meta.js` (registry and age limits). The age limits per source are in `meta.js`; each is `fresh` (latest up to this many days after the date the figure is about), `stale` (historical up to here, then hidden) and `collector` (the collector's own file must be this recent). The last good copy of each figure is kept in `localStorage` (`rl.saved.*`) and used only when the network fails.
- Calculators return `status: "estimate"` and show the inputs used.

## 5. Frontend (shell, Home and Settings built in Stage 3A)

- Hash router: `#/home`, `#/living`, `#/discover`, `#/settings` (`rl/router.js`). Views are native ES modules exporting `mount(ctx)`, which returns a DOM element built with `createElement` and `textContent` (never `innerHTML`); `script-src 'self'` already allows them. `ROUTE_VIEWS` in `rl/app.js` maps a route to its module: Living is `views/living.js` (it loads its own `living.css` on first open and `app.js` waits for it); Discover is `views/discover.js` (its figures come from `rl/discover.js` for the pure derivations and written explain rules, `rl/discover-data.js` for the data-layer methods, `rl/discover-chart.js` for the on-demand charts; its text is in `rl/i18n/discover.en.js` and `discover.ms.js`).
- i18n: `i18n/en.json` and `ms.json` keyed by id. A CI check fails if the key sets differ.
- State in `localStorage` under the `rl.` prefix: `rl.lang`, `rl.theme`, `rl.glass`, `rl.area`. No account, no server-side profile.
- Charts (Chart.js) and maps (Leaflet) are loaded on demand, only on Discover and the Explorer.
- Rule-based Explain This and Ask RakyatLens: pure functions that read the same `{value, meta, status}` objects. No numbers are hard-coded in rules. Ask is three layers: `ask.js` reads the words (pure), `ask-answer.js` builds an answer from `ctx.data` (no DOM), `ask-view.js` draws it. A question lives in the address (`#/home?ask=...&st=<state>`), so a refresh, a language switch or a shared link answers it again with current data.
- **Content Security Policy** (inherited, strict): no inline scripts, no inline event handlers, no new hosts without an explicit allowlist change. Written into the design system as well: no inline `style=` attributes (use classes), animation delays are classes, not inline custom properties.

## 6. Cloudflare Worker and PWA

### Worker changes approved by the owner (Stage 2, Planned)

1. `run_worker_first`: change from `true` to a path list (`/api/*`, the data JSON paths, `/`), so static files are served by Cloudflare without counting as Worker requests.
2. Cache API in front of the KV-backed JSON, with a short TTL, to cut KV reads.
3. Optional: skip the KV write when a collector's output is unchanged.
4. Remove the proxy to the original owner's MCP worker, the `FIDS_API_KEY` requirement, origin-trial token, and other hard-coded identifiers listed in AUDIT.md 1.8.

These belong to the repository-import thread and are not part of the branding work.

### Service worker (changes planned for Stage 6)

Today: network-first navigations, cache-first shell, network-first with offline fallback for `/api/*`, and the collector JSON bundles are never intercepted (a deliberate fix after a stale-data regression on 2026-08-10).

Planned: keep the shell precache; add "network first, fall back to the last good copy, mark it as saved data" for the dataset JSON, shown as "Saved data from <time>". This reverses the original's "never intercept data" decision, so **it needs the owner's approval before it ships**. Also: no unconditional `skipWaiting` (show an update prompt), rename the cache prefix to `rakyatlens-`, keep the CI rule that bumps `VERSION` whenever shell files change, and add a real maskable icon (`brand/icon-maskable-512.png`), `id`, shortcuts and screenshots to the manifest.

## 7. Free-tier budget

"Free" is not "unlimited". Figures from the audit; Cloudflare numbers were read from its documentation on 2026-12-09, the rest are estimates.

| Resource | Limit | Expected use | Mitigation |
|---|---|---|---|
| Worker requests | 100,000/day | Original config: every static file counts, roughly 20 to 30 per cold visit, so about 3,000 to 5,000 cold visits/day | Path-list `run_worker_first` (above) |
| Worker CPU | 10 ms per request | Fine for KV pass-through | Keep Worker logic small |
| KV reads | 100,000/day | 10 to 20 per page load with no caching | Cache API, longer browser TTL |
| KV writes | 1,000/day, 1 per second per key | About 710/day with every original schedule; about 300/day with core collectors only | Core collectors only; skip unchanged writes |
| KV storage | 1 GB | Small (a few MB) | None needed |
| GitHub Actions | Free for public repositories | About 550 runs/day with all schedules | Core collectors only; keep the repository public |
| Scheduled workflows | Cron can be delayed by hours; GitHub may pause schedules in an inactive public repository (not verified) | | Do not promise "every 10 minutes"; show the data time |

Upstream limits (not verified here): data.gov.my 4 requests per minute per API family, so new series go through collectors, not browsers.

## 8. Environments and branches

`main` is production, `staging` is for review (the repository-import thread creates both). Worker name, KV namespace and domain are new and owned by the RakyatLens account, never the original author's. First hosting target is a free `*.workers.dev` address; a custom domain costs money and is optional. Secrets needed for the core set: `CF_API_TOKEN` (KV edit) and `CF_ACCOUNT_ID` only.

## 9. Testing

Inherited: 27 Node tests and 98 pytest tests, plus CI checks for syntax, minify drift and service-worker version bump. Added in Stage 2: `node tools/brand/check_contrast.mjs` (152 colour-pair checks across light and dark). Planned: unit tests for calculators and the data contract, an i18n key-parity check, an accessibility pass and Lighthouse on Linux Chromium (the original gate hard-codes a macOS path).
