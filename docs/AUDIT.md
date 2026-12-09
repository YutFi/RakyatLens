# RakyatLens, Stage 1: Repository Audit

Status: **Stage 1 only. Nothing has been redesigned, migrated or deployed.**
This file is the only change in this branch. Stage 2 starts after approval.

| | |
|---|---|
| Audit date | 2026-12-09 |
| Working repo | `YutFi/RakyatLens` (public, **empty**: no commits, no `main` branch when audited) |
| Audited source | `mfaizalzain/mygov` at commit `0699606` (2026-12-09), 391 commits, MIT licence |
| Live original | https://malaysia-at-a-glance.com/ |
| Method | Full clone, read of README, Worker, all 19 workflows, all collectors, service worker, headers, manifest, data files; baseline tests run locally |

## 0. How to read this report

- **Verified** means I ran or read it myself in this session.
- **Estimate** means I calculated it from the code. The method is shown.
- **Not verified** means I could not check it, and the reason is given.

### What I ran

```bash
git clone https://github.com/mfaizalzain/mygov.git          # 114 files, 4.2 MB public/, 391 commits
node --check src/index.js public/app.js public/app.min.js public/sw.js   # all four: syntax OK
node --test tests/frontend_unit.test.mjs                     # 27 pass, 0 fail
python -m venv /tmp/venv-audit && pip install pytest pandas pyarrow "pymupdf>=1.26.5,<2"
python -m pytest tests/ -q                                   # 98 passed in 66 s
curl https://api.data.gov.my/... | https://malaysia-at-a-glance.com/... | https://api.open-meteo.com/...
```

The last command failed. The sandbox egress proxy returned HTTP 403 for all three hosts. So **I could not call any live API
or the live site from here.** Everything about upstream APIs below comes from the original code and README, not from live
calls. Stage 2 needs these hosts allowed, or the checks run on your machine or in GitHub Actions.

### Headline findings

1. **`YutFi/RakyatLens` is empty.** The code has to be imported from `mygov`. How to import it (history or not) is a decision for you (section 10).
2. The original is a **working, mature, no-framework app**: an 11,104-line `app.js`, 19 workflow files, 18 data files, 125 passing tests. The plan to keep and re-skin it is sound.
3. **The live data is not in git.** Collectors write to Cloudflare KV, not to the repo. The JSON files in `public/` are cold-start copies from **August 2026** (about 4 months old). A fresh RakyatLens deployment shows nothing current until its own KV namespace is created and collectors have run.
4. **The repo is hard-wired to the original owner's infrastructure** (KV namespace id, domains, an MCP proxy, a third-party holiday API, donation links, brand art). Deploying a copy unchanged would point at, or proxy to, someone else's services.
5. **The Worker likely cannot sustain much traffic on the free plan** because `run_worker_first: true` makes every static file request count as a Worker request (section 8).
6. **KV write usage is about 70% of the free daily write cap** from schedules alone (section 8).
7. **Several data-model gaps** affect what RakyatLens can honestly claim: no per-shop prices, no per-statistic metadata, the fuel card shows only the unsubsidised RON95 price, no "cost of living by state" dataset (section 4).

---

## 1. Existing architecture

### 1.1 Shape

```
GitHub Actions (schedules)            Cloudflare                         Browser
-----------------------------         --------------------------         ---------------------------
tools/collect_*.py  (Python)  --PUT-> Workers KV  (MYGOV_DATA)  --read-> Worker src/index.js
  stdlib only, except                   key per dataset                    |  /api/*  proxies + KV
  prices (pandas, pyarrow),                                                |  /*.json  KV, else static copy
  tourism/hotel (pymupdf)                                                  |  /  HTML + SEO splice
                                      public/  (static assets, ASSETS) <---+
                                                                           v
                                                           index.html + app.js (classic script, 11k lines)
                                                           styles.css, sw.js, manifest, Chart.js, Leaflet
```

- **No build step for source.** `app.js` and `styles.css` are hand-edited. `tools/minify_assets.sh` creates `app.min.js` and `styles.min.css` with `esbuild@0.28.2` via `npx`. CI fails if the committed `.min` files differ from a fresh build.
- **No `package.json`, no lockfile, no `requirements.txt`.** Python dependencies are installed ad hoc inside workflows. Node is only used through `npx` (wrangler, esbuild, lighthouse).
- **Hosting:** one Cloudflare Worker (`mygov`) with static assets (`./public`), a KV binding `MYGOV_DATA`, and a rate-limit binding `API_RATE_LIMIT`. A second `staging` environment exists in `wrangler.jsonc`. Deploys use Cloudflare Workers Git integration (push to `main` deploys production; `dev` deploys staging).

### 1.2 Repository inventory (verified)

| Path | Size | Role |
|---|---|---|
| `public/index.html` | 70 KB, 604 lines | Markup for every section, SEO `<noscript>` snapshot between `<!-- SEO:SNAP -->` markers, JSON-LD, origin-trial meta |
| `public/app.js` | 598 KB, 11,104 lines, ~275 top-level functions | All client logic. One classic script, global scope. Served as `app.min.js` (378 KB) |
| `public/styles.css` | 133 KB, 1,969 lines | Design system and layout. Served as `styles.min.css` (96 KB) |
| `public/sw.js` | 27 KB (mostly changelog comments), 446 lines | Service worker, version `mygov-v90` |
| `public/vendor/` | Chart.js 4.4.4 (206 KB), Leaflet 1.9.4 (148 KB + CSS) | Self-hosted. The README says SRI-pinned. Loaded on demand since v19 |
| `public/*.json` | 18 files, about 2.1 MB | Cold-start copies of collector output (see 1.5) |
| `src/index.js` | 52 KB, about 1,120 lines | Cloudflare Worker |
| `tools/` | 26 scripts (plus a brand PNG and a radar history file) | Collectors, KV uploader, SEO embed, prerender, icon and OG generators |
| `.github/workflows/` | 19 files | 18 `collect_*` workflows plus `ci.yml` |
| `tests/` | 12 Python files, 1 Node file | 98 pytest tests, 27 Node tests, all passing |
| `docs/` | 4 plans | Implementation plans written for the author's own agent ("Hermes") |
| `README.md` | 63 KB | Very detailed. **Partly out of date**: it still describes alerts and Ask MyGov features that later commits removed |

### 1.3 Frontend

- **Sections** (`SECTIONS` array, `app.js:761`): `hazards`, `weather`, `fuel` (labelled "Household"), `population` (People), `economy`, `finance`, `mobility` (Vehicles), `transport`. Each has `META` and `LOADERS[id] = {load, render, after, asOf}`.
- **Navigation** is a sticky nav with scroll-spy over one long page. There is no router. `#transport` in the live URL is only an anchor.
- **Language:** `I18N = { ms: {...} }` is a dictionary keyed by the **English source string**; `T(s)` looks it up and falls back to the English text. About 43 elements carry `data-i18n`. A missing key silently shows English.
- **Local storage keys:** `mygov.theme.v1`, `mygov.text.v1`, `mygov.lang.v1`, `mygov.location.v1`, `mygov.savedlocs.v1`, `mygov.pinned.v1`, `mygov.details.v1`, `mygov.radar.folded.v1`, and the cache prefix `mygov.cache.v11.` (15-minute TTL). `CK` must be bumped whenever a loader's return shape changes.
- **Dependencies:** only Chart.js and Leaflet at runtime. ZIP reading (GTFS) and GTFS-Realtime protobuf parsing are hand-written. Icons are inline SVG sprites (not Lucide).
- **Performance discipline:** a mandatory Lighthouse gate (`tools/lighthouse_gate.sh`: mobile performance >= 90, CLS <= 0.05, accessibility/best-practices/SEO = 100). It hard-codes a macOS Chrome path, so it needs adjusting for Linux.
- **Experimental on-device AI** (Chrome Prompt API / Gemini Nano): summaries, explain-metric, voice readout. Desktop Chrome only, off for almost everyone. The "Ask MyGov" assistant was **removed in v61** because a regex table with baked-in numbers stated stale figures as official. This is relevant to the RakyatLens "Ask" feature (section 6).
- **Festive themes** (Merdeka, Raya, CNY, etc.) change tokens and header motifs by date.

### 1.4 Cloudflare Worker (`src/index.js`)

| Route | Purpose | Data source | Storage |
|---|---|---|---|
| `/api/reverse`, `/api/geocode` | Reverse and forward geocoding (needs a User-Agent a browser cannot set) | OpenStreetMap Nominatim | Edge Cache API |
| `/api/geoip` | Visitor location from Cloudflare `request.cf` | Cloudflare | Not cached |
| `/api/gtfs` | Prasarana GTFS ZIP (avoids a cross-origin redirect) | api.data.gov.my | Edge cache 6 h |
| `/api/rapid` | Rapid KL live buses (kiosk feed). **The kiosk is decommissioned**; the feed now uses GTFS-RT first | Prasarana | Edge cache about 25 s |
| `/api/quakes` | USGS earthquakes within 500 km, merged with MET | USGS | Edge cache |
| `/api/flood` | JPS gauge telemetry at warning or danger | publicinfobanjir.water.gov.my | **KV first**, live fallback |
| `/api/aqi` | Air quality for 18 cities | Open-Meteo air-quality | **KV first**, live fallback |
| `/api/rapid-alerts` | Latest Rapid KL alert | KV (scraped by collector) | KV |
| `/api/fids` | Airport flight boards (injects `FIDS_API_KEY`) | api.myairports.com.my | KV first |
| `/api/bnm` | BNM OPR and Kijang Emas | KV only (BNM blocks Workers) | KV |
| `/slow.json`, `/prices.json`, ... (18 files) | Collector data | KV | **KV first, static file fallback**, `cache-control: public, max-age=600` |
| `/`, `/index.html` | Splices `seo_snap` and brief-band state into HTML | KV (2 reads) | KV |
| `/mcp`, `/sse`, `/openapi.*`, `/api/mygov_*` | **Proxied to `mcp.malaysia-at-a-glance.com`** | Original owner's MCP worker | n/a |
| `www` host | 301 to apex | n/a | n/a |

Guard (`guard()`): rejects cross-origin and non-same-site callers, then applies the `API_RATE_LIMIT` binding (120 per 60 s per IP per path, best effort).

### 1.5 Data collectors and workflows (verified from `.github/workflows/*.yml`)

All use `permissions: contents: read`, SHA-pinned actions (except `collect_bnm.yml`, which uses `actions/checkout@v4`), and `concurrency` groups. **None commit to git.** They `PUT` to KV with `tools/kv_upload.py push <key>` (one HTTP PUT per key, unconditional, with no "skip if unchanged" check).

| Workflow | Schedule (UTC) | KV key(s) | Upstream | Needed for RakyatLens? |
|---|---|---|---|---|
| `collect_slow` | 01:35, 04:35, 09:35 (FX only); 12:35 (full) | `slow`, `series`, `feed`, `seo_snap` | api.data.gov.my (`fuelprice`, `hh_income`, CPI, GDP, LFS, FX, population), mycal holiday API | **Yes (core)** |
| `collect_prices` | daily 13:30 | `prices` | storage.data.gov.my PriceCatcher Parquet (13 months, about 33 MB) | **Yes (core)** |
| `collect_geo` | 8th monthly, plus weekly Jul/Aug | `geo` | storage.dosm.gov.my, api.data.gov.my | **Yes** (district data) |
| `collect_hazards` | every 10 min | `aqi`, `flood` | Open-Meteo air quality, JPS | **Yes** (alerts, "Is there a flood warning?") |
| `collect_bnm` | daily 02:40 | OPR and Kijang Emas keys (written directly by the collector) | api.bnm.gov.my | Optional (OPR, gold) |
| `collect_health` | daily 21:07 | `health` | api.data.gov.my | Optional |
| `collect_cars` | monthly | `cars` | storage.data.gov.my (JPJ) | Optional (Discover) |
| `collect_tourism` | monthly | `tourism` | Tourism Malaysia PDF (pymupdf) | Optional (Discover) |
| `collect_hotel` | quarterly | `hotel` | Tourism Malaysia infographic | Optional (Discover) |
| `collect_travel` | weekly | `travel` | Holiday and school calendars; **Gemini** for one-liners (deterministic fallback exists) | Optional |
| `collect_insights` | after radar | `insights`, `forecasts` | **Gemini** narrates detected anomalies. **No key means an empty brief** | Replace narration with templates |
| `collect_radar`, `collect_news` | daily 21:19; 00:30, 07:00, 14:00 | `radar`, `feed`, `radar_history` | 6 news RSS feeds, Google Trends, Sebenarnya.my, **Gemini** | **Not in RakyatLens scope. Recommend not enabling** |
| `collect_rapid` | every 10 min | `rapid` | myrapid.com.my via **r.jina.ai** reader proxy | Not needed |
| `collect_fids` | every 10 min | `fids` | api.myairports.com.my (key extracted from the airport site's own JS) | **Not needed. Recommend not enabling** |
| `collect_traffic` | every 15 min | `traffic` | Telegram channel `t.me` (scraped) | Not needed |
| `collect_tomtom_traffic` | hourly 22:00 to 15:00 UTC (18 runs) | `traffic_incidents` | TomTom Traffic v5 (**API key**) | Not needed for v1 |
| `collect_election` | manual | `election` | SPR MySPRSemak (about 810 requests) | Not needed |
| `ci.yml` | push, PR | n/a | Checks (see 1.7) | **Yes** |

Why the collectors need a runner: PriceCatcher exists only as Parquet files, BNM and Incapsula-protected sites block Cloudflare Worker egress, and the data.gov.my API limit is 4 requests/minute per API family (per the README, not verified here).

### 1.6 PWA implementation

**Manifest** (`manifest.webmanifest`): `display: standalone`, `start_url: /`, `scope: /`, theme and background `#0a0c10`, icons SVG + 192 + 512. The "maskable" icon is **the same file as the "any" 512 icon**, with no safe-zone padding. There is no `id`, no `screenshots`, no `shortcuts`, and no `display_override`. iOS meta tags and an apple-touch-icon exist.

**Service worker** (`sw.js`, `VERSION = "mygov-v90"`):

| Request type | Strategy |
|---|---|
| Navigations | Network first, cached `/index.html` as the offline fallback |
| Shell (`/`, `index.html`, `app.js`, `styles.css`, manifest, icons, Chart.js, Leaflet) | **Precached at install, cache-first**. Updates only when `VERSION` changes |
| `api.data.gov.my` and `/api/*` | Network first, last good copy as fallback, tagged `x-mygov-cache: offline`. GTFS ZIPs never cached. Deliberately **not** stale-while-revalidate (would double the load on a 4/min API limit) |
| Collector JSON bundles (`/slow.json`, `/prices.json`, ... 18 paths, listed explicitly) | **Never intercepted.** Added after a 2026-08-10 regression where a cache-first copy kept the FX card days out of date |
| Other same-origin files | Cache first |
| Cross-origin (map tiles) | Left to the browser |

The `install` handler calls `skipWaiting()` and `activate` calls `clients.claim()`. There is **no "update available" prompt**, so a running page keeps its old JS while a new worker takes over. CI enforces a `VERSION` bump whenever `app.js`, `styles.css` or `index.html` change.

**Caching gap for RakyatLens:** because the data bundles bypass the service worker, **offline use shows no cached data except what the page's own 15-minute `localStorage` cache still holds.** The requirement "cached previously retrieved information" needs a safer rule than cache-first (see 5.4).

### 1.7 Security posture (good, keep)

Strict CSP with no `unsafe-inline` for scripts, no `unsafe-eval`, `frame-ancestors 'none'`, a `connect-src` allowlist (`api.data.gov.my`, S3 bucket, `api.open-meteo.com`), HSTS preload, COOP/CORP, a restrictive Permissions-Policy, and strict input allowlists in the Worker. The CSP still allows `static.cloudflareinsights.com`, though no analytics script is present in `index.html`. Any new code in RakyatLens must respect this CSP (no inline scripts, no new hosts without an explicit allowlist change).

### 1.8 Secrets and environment variables

| Name | Where used | Needed for RakyatLens v1? | Notes |
|---|---|---|---|
| `CF_API_TOKEN` | Every workflow that pushes to KV | **Yes** | Token scoped to Workers KV Storage: Edit |
| `CF_ACCOUNT_ID` | same | **Yes** | |
| `FIDS_API_KEY` | `collect_fids`, Worker; declared in `wrangler.jsonc` `secrets.required` | **No** | The README calls it a public key taken from the airport site's JS bundle. `wrangler deploy` **fails** if it is not set while it stays in `secrets.required`. Remove the declaration if flights are dropped |
| `GOOGLE_API_KEY` | radar, insights, travel (Gemini `gemini-flash-latest`) | **No** | See risk R7 |
| `TOMTOM_API_KEY` | `collect_tomtom_traffic` | **No** | |
| `~/.hermes/.env` | `collect_radar.py` fallback key lookup | **No** | Author's private agent environment. Remove |
| Origin-trial token | `<meta http-equiv="origin-trial">` in `index.html` | **No** | Bound to the original domain. Useless on another origin |

Hard-coded identifiers that must change (verified by grep):

- `tools/kv_upload.py:NAMESPACE_ID` and `wrangler.jsonc` (both places): KV namespace `40812fc5...`, the original owner's
- `wrangler.jsonc`: routes for `malaysia-at-a-glance.com`, `mygov.faizalmzain.com`; Worker name `mygov`
- `src/index.js`: `mcp.malaysia-at-a-glance.com` proxy; `UA = "mygov-dashboard/1.0 (+https://malaysia-at-a-glance.com)"` sent to Nominatim and others
- `tools/collect_slow.py:123`: `MYCAL = "https://mycal-api.huijun00100101.workers.dev/v1"` is **a third party's Worker**, and the holiday source
- `tools/collect_rapid.py`: User-Agent with the staging domain
- `index.html`, `robots.txt`, `sitemap.xml`, `llms.txt`, JSON-LD: canonical URLs, "Source on GitHub", and a Buy Me a Coffee link
- `.github/FUNDING.yml`: the original owner's donation account

---

## 2. Features worth preserving

| Feature | Why keep it | Where |
|---|---|---|
| **Collector pipeline to KV** with validation and freshness gates | The core asset. Refuses to publish bad or stale data ("a silently wrong index is worse than a stale one") | `tools/`, workflows |
| **PriceCatcher basket indices** (Jevons time index, district spatial price level, per-item monthly series, MoM/YoY) | The only grocery source; carefully built, cross-checked against DOSM CPI (+1.27% vs +1.4%) | `collect_prices.py`, `prices.json` |
| **Fuel series** incl. RON95, RON97, diesel and the `ron95_budi95` field | Core "Living" content | `collect_slow.py` |
| **CPI headline and core, state CPI, GDP, LFS, FDI, EPF** | Core "Discover" and "Living" content | `series.json` |
| **Population by state, district, constituency; district income, poverty, gini** | Powers My Area where the data supports district resolution | `geo.json` |
| **Flood stations and AQI collectors**, MET warnings, USGS quakes | Safety information. Already KV-first with fallbacks | `collect_hazards`, `/api/quakes` |
| **Weather** (MET forecast and warnings via data.gov.my, Open-Meteo for live and hourly) | "Will it rain today?" | `app.js` weather loader |
| **Geocoding and location pipeline** (GPS, GeoIP, postcode and search) | Basis of My Area. GPS is optional in the current design | `/api/reverse`, `/api/geocode`, `poskod` |
| **Data-freshness pill** ("data as of <date>", "may be delayed" via `MAX_AGE_DAYS`) | Same principle RakyatLens requires | `LOADERS[id].asOf` |
| **Worker, KV-first with static fallback, edge caching, rate limit** | Free-tier friendly in principle | `src/index.js` |
| **CSP and security headers** | Keep unchanged unless a change is justified | `_headers` |
| **CI guards** (SW VERSION bump, syntax check, minify drift, Node and pytest suites) | Prevent silent regressions | `ci.yml` |
| **Hand-written ZIP and protobuf readers, Chart.js on demand** | Zero-dependency approach fits the constraints | `app.js` |
| **EN/BM dictionary approach**, MET `_bm` fields | Existing translation work to reuse | `I18N` |
| **Tourism, hotel, cars, health, BNM, GTFS transport** | Good Discover content. Keep the collectors, show them later | various |
| **Test suites** (98 pytest, 27 Node) | Protect the collectors and utility functions | `tests/` |

## 3. Features needing improvement

| Area | Problem | Evidence |
|---|---|---|
| Information design | One 11k-line page of dense sections; charts dominate | `SECTIONS`, `index.html` |
| Navigation | Scroll-spy over one long page; no router; no back-stack | `app.js` |
| Plain-language layer | Only a `?` tooltip pattern and experimental on-device AI (desktop Chrome only). No rule-based "What does this mean / Why care / How does it compare" | README "On-device AI" |
| Per-statistic provenance | Source and freshness exist per **section** (`META.eps`, `asOf`), not per **statistic**. No structured record of measure, geographic coverage or period | `META`, `LOADERS` |
| Grocery claims | See section 4 | `prices.json` |
| Fuel presentation | The fuel card shows `ron95` (unsubsidised, 3.77) only; `ron95_budi95` (1.99) is collected but not the headline. A calculator would mislead without both | `slow.json` `fuel.latest` |
| Offline | Data bundles are never cached by the service worker; no "you are viewing saved data from <time>" state | `sw.js` |
| SW updates | `skipWaiting` + `clients.claim` with no user-visible prompt | `sw.js` |
| Manifest | No real maskable icon, no `id`, screenshots or shortcuts | `manifest.webmanifest` |
| Accessibility | Claimed to pass at 100 on Lighthouse (not re-measured). Touch-target and contrast work done up to v90. EN/BM falls back silently to English for missing keys | README, `T()` |
| Bundle weight | 378 KB minified JS and 96 KB CSS before any data, against the "low-bandwidth" goal | file sizes |
| Docs | README is long and partly stale; plans reference the author's private agent | `docs/` |
| Branding | Everything (name, icons, OG image, themes) is the original's | `icons/`, `manifest` |
| Repo hygiene | No `package.json` or `requirements.txt`; `app.js` and `app.min.js` both committed (CI-enforced to match) | repo root |

## 4. Data gaps that limit what RakyatLens can honestly say

These come from the product brief compared against the actual data shapes in `public/*.json` and the collectors.

1. **No per-shop item prices.** `prices.json` holds, per item, a national monthly series; per district, a basket index; per district, up to 3 "cheapest premises" ranked by relative basket price over a window (`cheapest`, min 15 basket items); per item, only the 5 cheapest and 5 dearest districts (`itemGeo`, in the collector, absent from the stale committed copy). So:
   - "Cheapest shop for chicken" **cannot be answered**.
   - "Lowest basket price level among shops in <district>, as of <asOf>, based on N items" **can**.
   - Observation date is **dataset-level** (`asOf`), not per premise or per price. Premise records have no date of their own, so any shop ranking must show the dataset date and the "partial month" flag, and must not say "currently cheapest".
   - A free-form "compare any two districts for item X" is not possible beyond the tails.
2. **No cost-of-living level by state.** State CPI is an **index over time** (base-year relative), not a price level, and cannot rank states by cost. The only cross-place level measure is the PriceCatcher spatial index (groceries only). "Which state has lower cost of living?" can be answered only as "grocery price level plus inflation, and here is what that does not cover". Do not invent a composite score.
3. **Household income** is national (mean and median, latest 2024) plus district medians in `geo.json`. A "household expense estimate" would need a benchmark dataset I did not find in the repo. This is a candidate only after a source is checked.
4. **Purchasing-power calculators** are derivable (CPI plus income) but are **estimates**, and must be labelled as such.
5. **Fuel:** `fuelprice` carries `ron95` (unsubsidised), `ron95_budi95`, `ron95_skps`, `diesel`, `diesel_budi`, `diesel_skds`, `diesel_eastmsia`. The calculator must let the user pick the price applicable to them and must not assume eligibility. I did not research the programme rules; Stage 4 must read the dataset's catalogue notes before wording anything.
6. **Flood warning "in my area":** the data is JPS gauge stations at warning or danger (point locations, state counts) plus MET warnings. It is not a district-level flood forecast. Only claim "stations near you" and "official warnings that name your state".
7. **District-level data** exists for population, composition, income, poverty and gini and for grocery price level. It does **not** exist for weather (MET locations include districts and towns), CPI, fuel or hazards in a uniform way. My Area must show a district label only where the dataset supports it.
8. **Notifications:** not implemented in the original. Web Push needs a push endpoint, VAPID keys and a subscription store, which means KV writes per subscriber on a 1,000/day write cap. **Recommend deferring** (also on iOS it only works for an installed PWA).
9. **The "daily briefing" depends on Gemini.** The detection step (anomalies) is deterministic; only the wording is generated. For RakyatLens, the wording can be templates in EN and BM.

## 5. Proposed frontend structure

Stay on plain HTML/CSS/JS. **No framework and no bundler.** Native ES modules work under the existing CSP (`script-src 'self'`).

### 5.1 Strategy: add a new shell, keep the old dashboard intact

Do not rewrite `app.js`. It is interconnected (globals, `LOADERS`, cache keys, `index.html` ids). Instead:

- The new RakyatLens app lives under `public/rl/` and a new small `public/index.html`.
- The existing dashboard is preserved as a full data explorer (`public/explorer.html` plus the existing `app.js`/`styles.css`, behaviour unchanged), linked from Discover as "Full data dashboard". **No existing feature is removed.** Features move into the new Discover and Living views over time, reusing the same JSON files and Worker routes.
- Both shells read the **same** data files and Worker routes, so no collector changes are needed for the redesign.
- Cost: the service worker precache list grows and both bundles stay in the repo. This is a deliberate trade for "keep the application working after each stage".

### 5.2 Layout

```
public/
  index.html                  new, small shell (nav, <main id="view">, ES module entry)
  explorer.html               the existing dashboard markup (moved, unchanged apart from asset paths)
  app.js, styles.css (+ .min) existing dashboard code, untouched in Stage 3
  rl/
    app.js                    boot, router (hash: #/home #/living #/discover #/settings), view mounting
    store.js                  localStorage (rl.*), lang, theme, My Area, migrations
    data.js                   fetch + cache of the existing JSON/API; returns {value, meta, status}
    meta.js                   SOURCES registry: source, licence, frequency, coverage, measure, per dataset
    i18n/en.json, ms.json     keyed ids (not English-string keys); a CI check that both have the same keys
    views/home.js living.js discover.js settings.js
    calc/fuel.js grocery.js purchasing.js    pure functions, unit-tested in Node
    explain/*.js              rule-based Explain This text (EN/BM) + comparisons
    ask/intents.js            rule-based intent router (keywords, then screen or calculator)
    share.js                  navigator.share, copy-link fallback
    ui/                       card, stat, chip, sheet, tabs, skeleton, offline badge
    icons.svg                 self-hosted Lucide subset (ISC licence), only the icons used
  rl.css                      tokens (navy/teal/emerald, light/dark), base, components, reduced motion
```

### 5.3 Screens

| Tab | Content | Existing data it reuses |
|---|---|---|
| **Home** | Greeting and My Area; "Ask about Malaysia..." box; one daily overview card; fuel summary; grocery insight; weather; at most one alert (flood or weather warning, shown only if active); quick calculators | `slow.json`, `prices.json`, MET and Open-Meteo, `aqi.json`/`flood.json`, `insights.json`/`forecasts.json` |
| **Living** | Fuel prices and fuel-cost calculator; grocery comparison with date and place; CPI and inflation; household income; purchasing-power estimate | `slow.json`, `prices.json`, `series.json`, `geo.json` |
| **Discover** | Population, states and districts, economy, GDP, employment, tourism, transport; link to the full dashboard | `geo.json`, `series.json`, `tourism.json`, `hotel.json`, `cars.json`, GTFS |
| **Settings** | EN/BM, light/dark/system, state and district (no GPS required), location preferences, data sources and methodology, privacy, about | `store.js`, `meta.js` |

### 5.4 Cross-cutting rules (matching the brief)

- Every figure renders through one component that takes `{value, meta, status}` and shows **source, last updated, reporting period, geographic coverage, what it measures**, and a status of `live`, `latest`, `historical`, `estimate`, `warning` or `unavailable`.
- A failed or missing dataset renders an **honest unavailable state**. The stale August 2026 files in git must not render as current: `data.js` compares `generated`/`asOf` with `MAX_AGE_DAYS` and labels or hides them.
- **Offline rule for data JSON:** network first, fall back to the last good copy, mark the response (`x-rl-cache: offline`), and show "Saved data from <time>". This is **not** cache-first, so it cannot reproduce the 2026-08-10 stale-FX regression, but it does reverse the original's "never intercept data bundles" decision, so it needs your approval in Stage 6.
- **Update prompt:** drop the unconditional `skipWaiting`; show "New version available, reload" and call `skipWaiting` from the page.
- Keep the CI rule: bump `sw.js` `VERSION` (rename cache prefix to `rakyatlens-`) whenever shell files change.

## 6. Recommended implementation order (Stages 2 to 7)

| Stage | Scope | Exit criteria | Main risks |
|---|---|---|---|
| **2 Foundation** | Import source into RakyatLens; **new** KV namespace, Worker name and domain placeholders; remove or neutralise the MCP proxy, FIDS secret requirement, Hermes paths, donation links, origin-trial token; new name, icons and OG; `staging` branch; docs set (PRODUCT, FEATURES, ARCHITECTURE, DATA_SOURCES, ROADMAP, CHANGELOG); keep MIT notice and credit; tokens and design system in `rl.css`; add `requirements.txt` | Staging deploys; collectors for the **core set** run into the **new** KV; CI green; the old dashboard still works at its own URL | Cloudflare account setup, token scopes, empty KV on first load |
| **3 Frontend shell** | Router, four tabs, `data.js` with meta and status, i18n, theme, empty and unavailable states; views read existing data | Home/Living/Discover/Settings render real data or honest unavailable states; Lighthouse gate passes | Scope creep; bundle size |
| **4 Everyday features** | Fuel (with both prices), grocery (dated, located, with caveats), CPI and inflation, weather, calculators, My Area (state and district, localStorage) | Each number shows its provenance; calculators unit-tested | Data gaps in section 4; Open-Meteo terms |
| **5 Explain and compare** | Explain This (templated EN/BM), Ask RakyatLens (rule-based, labelled as such), state comparisons, sharing | Every explanation maps to dataset fields; no claim beyond the data | The v61 lesson: do not bake numbers into rules; read live data |
| **6 PWA and quality** | Manifest (maskable icon, id, shortcuts), update prompt, offline data rule, accessibility, performance, language and mobile testing | Installs on iOS and Android; offline shows saved data with age; Lighthouse and axe pass | iOS PWA quirks; cache-version discipline |
| **7 Final verification** | End-to-end flows, every collector run once against the new KV, SW update test, deployment checklist | No important feature broken; documented free-tier headroom | Cron delays; first-run empty KV |

Order rationale: Stage 2 first because nothing runs until the KV and Worker exist. Provenance and status (Stage 3) come before features so every later number is honest by construction. Notifications and push are **not scheduled** (section 4, item 8).

## 7. External services and secrets required

Everything below is free to start. "Free" does not mean unlimited (section 8).

| Service | Needed for | Cost | Account/secrets |
|---|---|---|---|
| GitHub (public repo) and Actions | Source, CI, scheduled collectors | Free for public repositories (as I understand GitHub's terms; not re-checked today) | None beyond the repo |
| Cloudflare Workers + KV | Hosting, API, data store | Free plan | `CF_ACCOUNT_ID`, `CF_API_TOKEN` (KV Edit), a **new** KV namespace id, a Worker name, optionally a custom domain (a domain is **not** free) |
| api.data.gov.my / storage.data.gov.my / storage.dosm.gov.my | Fuel, CPI, GDP, LFS, income, population, MET forecast and warnings, PriceCatcher | Free, CC BY 4.0 (the developer portal states "License: CC BY 4.0"; attribution wording to confirm) | None required in the original code |
| Open-Meteo | Live and hourly weather, AQI | Free for non-commercial use per their terms (**not verified here**; the sandbox blocked the host) | None |
| OpenStreetMap Nominatim and tiles | Geocoding, map tiles | Free, with usage policy (User-Agent, rate limits, attribution) | None; Worker sets the UA |
| USGS earthquake feed | Earthquake alerts | Free | None |
| JPS publicinfobanjir | Flood gauges | Public site, **no formal API terms found in the repo** | None |
| BNM OpenAPI | OPR, gold | Free | None |
| Gemini (Google) | Radar, briefing, travel one-liners | Has a free tier, but it is an AI dependency | `GOOGLE_API_KEY`. **Recommend not using** |
| TomTom Traffic | Urban traffic ticker | Free tier with daily request cap | `TOMTOM_API_KEY`. **Not needed** |
| r.jina.ai, Telegram `t.me`, SPR, airport FIDS | Rapid alerts, highway traffic, elections, flights | Scraping of third-party sites | **Not needed. Recommend not enabling** |
| mycal holiday API (`mycal-api.huijun00100101.workers.dev`) | Public and school holidays | A **third party's** free Worker, no agreement | Replace or ask the owner. Holidays are also available from data.gov.my, which I have not checked |

Minimum secrets for the recommended core: **`CF_API_TOKEN`, `CF_ACCOUNT_ID`**. Nothing else.

## 8. Free-tier constraints (not unlimited)

Numbers marked (docs) were read from Cloudflare's documentation pages today (stored copies dated 2026-12-08). Other figures are my estimates from the code.

### Cloudflare Workers Free (docs)

- **100,000 requests per day**, resetting at midnight UTC; past that, requests fail with Error 1027.
- **10 ms CPU per request**, 50 subrequests per invocation, 100 Workers per account.
- Static asset requests are "free and unlimited" **only when served without invoking the Worker**. With `run_worker_first`, matching requests "will always invoke your Worker script", and so count toward the 100,000.

### Workers KV Free (docs)

- **100,000 reads/day**, **1,000 writes/day** (different keys), 1 write per second per key, 1 GB storage, 25 MiB per value.

### Estimates for this codebase

| Item | Estimate | Basis |
|---|---|---|
| **KV writes/day from schedules** | **about 710 of 1,000 (about 70%)** | hazards 144 runs x 2 keys = 288; rapid 144; fids 144; traffic 96; tomtom 18; slow 7; remainder (prices, health, radar, insights, bnm, news) about 15 |
| KV writes if only the recommended core runs | about 300 | hazards 288 plus daily jobs |
| Worker requests per **cold** visit | about 20 to 30 | `wrangler.jsonc` sets `run_worker_first: true`, so `index.html`, `app.js`, CSS, icons, vendor files and every JSON all hit the Worker |
| Daily visitors before Error 1027 (cold visits only) | roughly 3,000 to 5,000 | 100,000 / 20 to 30. Returning visitors with a warm service worker use far fewer |
| KV reads per page load | about 10 to 20 | Each data JSON is a KV `get`, plus 2 for `index.html`. **No Cache API on the KV path**, so every request reads KV. `cache-control: max-age=600` helps only the browser |
| Visitors before the KV read cap | roughly 5,000 to 10,000 per day | 100,000 / 10 to 20 |

The capacity numbers are rough; real traffic mix will differ. Two cheap fixes exist and need your approval because they change `wrangler.jsonc` and the Worker: (1) switch `run_worker_first` from `true` to a path list (`/api/*`, the data JSON paths, `/`), so assets are served free and unlimited; (2) wrap KV-backed JSON in the Cache API with a short TTL. A third, skipping the KV `PUT` when content is unchanged, would cut writes.

### GitHub Actions

- Standard runners are free for public repositories; a private repository has a monthly minute allowance instead. About 550 scheduled runs per day at a 1-minute minimum each would exceed 2,000 minutes/month quickly, so **keep the repo public** or reduce the schedules.
- The original notes crons arriving **1 to 2.5 hours late**. "Every 10 minutes" is best effort.
- As I understand GitHub's policy, scheduled workflows in a public repository are disabled after 60 days without repository activity. Not verified today; worth a check in Stage 2.

### Upstream limits (from the original README and my memory, not verified here)

- data.gov.my: 4 requests/minute per API family. The weather loader uses 3 of 4 per visit directly from the browser, so adding a new live call on Home is expensive. New series should go through the collectors.
- Open-Meteo and TomTom free tiers have request caps and use conditions; check them before relying on them. TomTom is not in the recommended core.

## 9. Risks

| # | Risk | Severity | Mitigation |
|---|---|---|---|
| R1 | **Empty repo, no import decision.** History or no history affects credit and traceability | Medium | Decide in section 10 (Q1). MIT requires keeping the copyright notice |
| R2 | **Deploying the copy unchanged touches the original owner's resources**: their KV namespace id (writes would need their token and would fail), `/mcp` proxy to their worker, domains, third-party holiday API | High | Stage 2 checklist (section 1.8) |
| R3 | **Stale cold-start data (August 2026) shown as current** before collectors run | High | Provenance and age checks in `data.js`; run collectors once before first deploy |
| R4 | **Free-tier ceilings** (Worker 100k/day, KV 1,000 writes/day, about 70% used) | High | Drop non-core collectors; path-based `run_worker_first`; Cache API; skip unchanged writes |
| R5 | **Monolithic `app.js`** (11k lines, global state). A split could break loaders | Medium | Do not split. Run it in parallel as the explorer (5.1) |
| R6 | **Service-worker cache discipline.** Missed `VERSION` bump strands users on an old shell (already happened once, v75) | Medium | Keep the CI check; rename the prefix |
| R7 | **Gemini dependency and AI claims.** Briefing and radar need a key; the brief says no dependency on paid AI services | Medium | Not enabled; templates; label Ask as rule-based |
| R8 | **Scraped sources** (Telegram, r.jina.ai, airport key extracted from site JS, news RSS, Incapsula-protected page): terms and stability are uncertain | Medium | Out of scope for RakyatLens; leave disabled |
| R9 | **Third-party holiday Worker** can vanish or change | Medium | Replace or vendor a static holiday list from an official source |
| R10 | **Misleading numbers by omission**: unsubsidised RON95 as the headline; shop "cheapest" without a date; state "cost of living" from CPI | High | Rules in section 4 and 5.4 |
| R11 | **Branding and licence**: original icons, OG image, name, festive art, donation links; MIT licence | Medium | Replace brand assets; keep the LICENSE notice; keep data attribution (CC BY 4.0) |
| R12 | **Lighthouse gate path is macOS-only**; CI does not run Lighthouse | Low | Adapt the script for Linux Chromium in Stage 3 |
| R13 | **Docs drift**: README mentions removed features; plans reference a private agent | Low | Rewrite in Stage 2 documentation |
| R14 | **No dependency manifest**; `npx -y` pulls unpinned tools at CI time (esbuild is version-pinned) | Low | Add `requirements.txt`; pin lighthouse and wrangler |
| R15 | ~~Sandbox could not reach upstream APIs~~ Resolved on 2026-12-09: hosts allowed, see addendum A | Info | Done |
| R16 | **Language:** keys are English strings, so a missing BM string silently shows English | Low | Use keyed ids and a parity check |

## 10. Decisions I need from you

1. **Import method (Q1).** Recommended: **import the source with full git history** on a new `main`, plus a `NOTICE`/credits file naming the original author and linking `mfaizalzain/mygov`. This keeps attribution traceable. Alternative: a single squashed "initial import" commit.
2. **Keep the old dashboard as a secondary page (5.1).** Recommended yes, so no feature is removed.
3. **Collector scope.** Recommended: enable only the core set (slow, prices, geo, hazards, optionally bnm/health/cars/tourism/hotel); leave radar, fids, rapid, traffic, TomTom, election and Gemini features **disabled**, not deleted.
4. **Cloudflare.** Do you already have a Cloudflare account and want a `workers.dev` URL first, or a custom domain? A domain costs money; `workers.dev` is free.
5. **Worker and caching changes (section 8).** OK to change `run_worker_first` to a path list and add Cache API caching in Stage 2?
6. **Network access for the next stages**, so I can check live APIs from this environment.

**Stopping here. No code, workflow or configuration has been changed.**

---

## Addendum A: live checks (2026-12-09, after hosts were allowed)

Run from the audit environment. `curl` results:

| Check | Result |
|---|---|
| `api.data.gov.my/data-catalogue?id=fuelprice...` (no trailing slash) | HTTP 301, confirming the README's trailing-slash rule |
| `.../data-catalogue/?id=fuelprice&limit=2&sort=-date&filter=level@series_type` | 200. Latest row 2026-12-03: `ron95` 3.42, `ron97` 3.65, `diesel` 4.42, **`ron95_budi95` 1.99**, `ron95_skps` 2.05, `diesel_budi` 2.1. Confirms audit section 4 item 5: the dataset carries both prices |
| `.../data-catalogue/?id=pricecatcher` | **404**, confirming PriceCatcher is not on the OpenAPI |
| `storage.data.gov.my/pricecatcher/pricecatcher_2026-11.parquet` | HTTP 200 |
| `api.data.gov.my/weather/forecast/?limit=1` | 200, MET forecast with Malay text fields |
| `api.open-meteo.com/v1/forecast?...current=temperature_2m` | 200 |

Not re-checked: `malaysia-at-a-glance.com` (not allowed, not needed), Open-Meteo and data.gov.my usage terms and rate limits.

## Addendum B: GitHub-only hosting option (question from the owner)

See the thread reply. Summary: GitHub Pages can host the static app, but would lose the Worker routes, KV, custom headers and sub-hourly data.
GitHub Pages limits (GitHub docs, stored copy dated 2026-10-27): published site 1 GB; soft 100 GB/month bandwidth; soft 10 builds/hour (does not apply to custom Actions deployments); 10-minute deployment timeout; not intended as free hosting for commercial SaaS.
