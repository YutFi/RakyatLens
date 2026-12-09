# RakyatLens: Stage 7 verification

Run on 2026-12-09 from a cloud sandbox against the code on `main` (`a5464e8`, before the Groceries fix) plus the fixes in the pull request that carries this file.
Pass means "checked and it works as described". Fail means "checked and it was broken". Not tested means "could not be checked from here"; those are listed at the end and are not claimed as passing.

## Summary

| | |
|---|---|
| Bugs found | 1 serious, 4 small. The serious one was fixed on `main` by PR #10/#11 while this report was being written (a separate live-data thread found the same cause); the rest are fixed in this PR. |
| Serious | **Groceries said "not available" on real collector output.** The collector leaves the basket index of the month still being collected as `null` (its own workflow validator allows that), and the app refused any `null`. The sample data in the tests had no null, so every suite passed while the live card was broken. Fixed in `public/rl/derive-living.js` (PR #10/#11); this PR adds a second regression test for the cases that fix does not cover. |
| Not verified | The live site (`rakyatlens.arifflutfi003.workers.dev`): the sandbox network blocks `workers.dev`. Everything below was run against the same Worker code, locally, with real collector output. |
| Why live data was empty | No collector workflow had ever run (zero non-CI runs in Actions until 06:30 UTC today). The four core collectors then ran and uploaded to KV successfully. |

## 1. Automated suites (all pass)

| Suite | Result |
|---|---|
| Unit, `node --test tests/*.test.mjs` | 154 pass (152 before, plus a grocery regression test and a Worker-config test) |
| Python, `pytest tests/` | 110 pass |
| Browser: shell / living / discover / ask / pwa / quality | 40 / 56 / 50 / 53 / 30 / 45 pass |
| `wrangler deploy --dry-run` (production and `--env staging`) | Both valid; bindings listed: KV, rate limit, assets |
| CI on `main` and `staging` | Green (latest run `a5464e8`) |

These browser suites use sample data. They are why section 2 exists.

## 2. Flows on real data

Method: ran `collect_slow.py`, `collect_prices.py --months 13` and `collect_geo.py` against the real APIs, loaded the output into a local KV, ran the real Worker with `wrangler dev` (real `_headers`, so the real CSP applies), and drove it with Chromium at 390 px.

| Flow | Result |
|---|---|
| Home (petrol RON95 3.42 / BUDI95 1.99, area card, weather live, In brief) | Pass |
| Living: fuel, inflation (national and state), household income, calculators, pay vs prices | Pass |
| Living: **groceries** | **Fail, then fixed** (see Summary). Now shows the basket change, item list, district compare |
| Discover: population, states, districts, economy, jobs, new vehicles, 6 charts open under the real CSP | Pass |
| Discover: tourism | Shows "not available" (collector is off by design). Honest empty state, not a bug |
| Settings: choose state then district, saved to the browser, Home area card updates | Pass |
| Ask (petrol question, "which state is cheaper" refuses to invent a ranking) | Pass |
| Share (no native share in the headless browser, so it copies the text and link) | Pass |
| EN and BM, light and dark, all four screens | Pass: no missing keys, no page errors. BM wording is not reviewed (see below) |
| `/explorer` | Pass. Loads; its panels for switched-off collectors answer 503 and show empty |
| CSP | No violations while using every screen, charts included |
| Unknown paths | Serve the app shell (single-page fallback) |

## 3. Collectors and APIs

| Collector | Run here against the real API | Run in GitHub Actions (user, 2026-12-09) |
|---|---|---|
| Slow (fuel, CPI, labour, GDP, vehicles, population) | Pass, 17 KB `slow.json`, 656 KB `series.json`, in 36 s | Success, uploaded to KV |
| Prices (PriceCatcher) | Pass, 13 months, 242-item basket, 148 KB | Success, uploaded |
| Geo (population, income, poverty, seats) | Pass, 196 KB | Success, uploaded |
| Hazards (AQI, flood) | **Blocked here** (`air-quality-api.open-meteo.com` and the flood host return 403 from the sandbox proxy) | Success, uploaded. The new app does not read these; only `/explorer` does |

Could not read: Actions job logs and the repository variables and secrets (the proxy blocks those paths). The runs' step results come from the Actions API: every step succeeded, including "Upload data to Cloudflare KV".
Also blocked from here: `workers.dev`, `api.bnm.gov.my`, `nominatim.openstreetmap.org` (used only by `/api/reverse`, `/explorer`). Holidays need the `HOLIDAY_API_BASE` variable; it is unset, so holidays are skipped (nothing in the new app depends on it).

Collector hygiene found: `tools/collect_fids.py` carried a default flight-board key. It is a public key from the airport's own web bundle, not the original owner's secret, but a default in the repository is the wrong place for it. Removed; the collector now stops with a clear message if `FIDS_API_KEY` is unset (it is off in the core set).

## 4. Deployment and leftovers

| Item | Result |
|---|---|
| `wrangler.jsonc`: Worker `rakyatlens`, staging `rakyatlens-staging`, both `workers_dev`, no routes, previews block present | Pass |
| Original owner's Cloudflare account, zone, KV id, domain, secrets | None found in config, workflows or source (searched ids, hosts, emails) |
| `.github/FUNDING.yml` | Empty template, nothing of the original owner's. Left as is |
| Git history | Contains the original author's name and email on purpose (full history import, credited in `NOTICE.md`) |
| Old product name "Malaysia at a Glance" | Was still the title, heading and social tags of `/explorer`, and all of `llms.txt`. **Fixed**: now "RakyatLens Explorer"; `llms.txt` rewritten |
| `tools/make_og.py` | Old name and domain text updated. Its image (`public/og-image.png`) cannot be regenerated here (the script needs macOS fonts), so `/explorer` now points its social image at the new `brand/og-image.png` |
| Placeholder `rakyatlens.example` in canonical, Open Graph, sitemap, robots | **Fixed**: set to `https://rakyatlens.arifflutfi003.workers.dev` with `tools/set_site_url.py`. Rerun it if a custom domain is bought. Also set the repository variable `SITE_URL` (owner action) so the SEO feed matches |
| Remaining "mygov" mentions | Credit lines (README, NOTICE, About text), historic comments, and the explorer's `mygov_rf` cookie name. Intentional or harmless |
| `Permissions-Policy` header | Contained an unknown feature (`battery`) that made Chrome log a warning on every page. Removed |
| Staging Worker connected to the staging branch, Cloudflare build settings | **Not tested** (needs the Cloudflare dashboard) |

## 5. Service worker

| Check | Result |
|---|---|
| Version bump gate in CI | Pass. This PR bumps `rakyatlens-v97` to `v98` because shell files changed |
| Install, offline reload, update bar, "Update" reloads once on the new version, old caches deleted | Pass (`pwa.e2e.mjs`, 30 checks) |
| Figures never cached by the worker; location lookups never stored | Pass |
| Registration works under the real CSP through the real Worker | Pass (one registration) |
| An update from the real previous production build to this one | Not tested (needs two deployed builds in one browser) |

## 6. Free-tier usage (real numbers)

Measured in a browser through the real Worker, first visit with an empty cache, 390 px:

| Screen | Requests | Data files |
|---|---|---|
| Home | 47 | `slow` 17 KB, `geo` 191 KB, `series` 641 KB (raw) |
| Living | 49 | `slow`, `prices` 145 KB, `series` |
| Discover | 51 | `slow`, `geo`, `tourism` (503), `series` |
| Settings | 43 | none |

Compressed (gzip), the app code is about 109 KB and `series.json` about 160 KB, so a first Home visit is roughly 320 KB on the wire. Returning visits take the shell from the service worker and fetch only the 3 data files (and a service-worker check).

Free limits: Worker requests 100,000 per day, KV reads 100,000 per day, KV writes 1,000 per day. Assumption for the visit mix: 30% first visits, 70% returning.

| Per day | Before this PR (`run_worker_first: true`) | With the path list in this PR |
|---|---|---|
| Worker requests per first visit | 47 | 3 |
| Worker requests per returning visit | about 4 | 3 |
| Average per visit | about 17 | 3 |
| Visits per day before the 100k limit | **about 5,900** | **about 33,000** |
| KV reads per visit | 3 | 3 (limit about 33,000 visits) |

Collectors:

| | Per day |
|---|---|
| KV writes | At most 144 hazard runs x 2 keys = 288, plus slow 7, prices 1, geo under 1. About 300 at worst, 30% of the limit. The uploader skips unchanged values, so usually less |
| GitHub Actions | The repository is public, so standard runners are free and unlimited. Observed run times: hazards 12 s, slow 36 s, prices 85 s, geo 3.5 min. If the repository ever goes private, the 144 hazard runs a day (1 billed minute each, 4,300 a month) would exceed the 2,000 free minutes |
| GitHub rule | Scheduled workflows in a public repository are switched off after 60 days without repository activity; a commit or a manual run restarts them |

### Recommendation on the deferred optimisations

1. **Path-based `run_worker_first`: do it now (included as its own commit).** It was the only one that mattered: it moves the ceiling from about 5,900 to about 33,000 visits a day by letting the shell, modules and icons skip the Worker. It is config only, covered by a new test that fails if a Worker route is missing from the list, and was exercised locally (8 expected routes ran the Worker; the app shell, modules, icons, manifest and service worker did not). Staging will show it on the real edge before it reaches production.
2. **Cache API for the KV files: not needed now.** KV reads would be the next limit at the same 33,000 visits a day, and the Worker request count (3 per visit) is the same limit, so caching would not raise the ceiling. Revisit if the site passes about 10,000 visits a day.
3. **Combined home file: not needed for the free tier.** It would help slow phones (Home downloads the whole 160 KB-compressed `series.json` for two numbers), not the limits. A small `home.json` written by the slow collector is a reasonable Stage 8 item.
4. Hazards every 10 minutes feeds only `/explorer`. Within limits, but `*/30` would cut writes and Actions runs by two thirds if that is wanted.
5. Not measured: Worker CPU time on the real edge (the free plan allows 10 ms; the Worker only passes strings through, but this was not measured on Cloudflare).

## 7. Not tested, and why

- The live site and the real Cloudflare KV (sandbox blocks `workers.dev`). Open the site once after the next deploy; the Groceries card should show a basket change.
- Real phones: iPhone Safari install and offline, Android Chrome install, maskable icon crop, status bar.
- Screen readers (VoiceOver, TalkBack), Windows high contrast, 400% zoom.
- Lighthouse and real 3G/4G timing.
- Native Bahasa Melayu review (wording list in `QUALITY.md`).
- The AQI and flood API calls, BNM, Nominatim (blocked here); holidays (variable unset).
- Cloudflare dashboard settings (build config, staging connection, secrets), GitHub repository variables and secrets.
- Collectors outside the core set (switched off on purpose and not built out).
