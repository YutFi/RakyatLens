# RakyatLens: Quality and test record

This is the record of what was run to check the app, what passed, what failed, and what has not been tested. It is
written to be honest about limits. Every result below was produced by the command named in it, on the commit named here.
Nothing is listed as passed unless it was run.

**Stage 9 run:** branch `redesign-docs-tests`, based on `staging` at commit `78ceb99` (PR #64), plus the restore of the 50-litre fuel sentence on Home (`sw.js` VERSION `rakyatlens-v121`) that the owner chose on 14 December 2026. Headless Chromium on Linux,
Node 22 (v22.23.5 in the sandbox). Browser checks use the preview server (`tests/e2e/preview_server.mjs`), which serves sample
data with moved dates. Those are old numbers with new dates, so the figures in the checks are not real figures.
No run used a real phone, and no run reached the live site (the sandbox cannot reach `workers.dev`).

## Results at a glance

| Check | Command | Result |
|---|---|---|
| Unit tests | `node --test tests/*.test.mjs` | 237 of 237 pass (final code) |
| Collector tests | `python3 -m pytest tests -q` | 110 of 110 pass |
| Undefined identifiers in the app | ESLint with `no-undef` only, over `public/rl/**/*.js` (62 files) | Clean, exit 0 |
| Syntax of the Worker and the client | `node --check src/index.js`, `public/app.js`, `public/app.min.js`, `public/sw.js` | Pass |
| Minified assets match source | `bash tools/minify_assets.sh` then `git diff --exit-code` | Pass, no diff |
| Worker bundle | `npx wrangler deploy --dry-run` | Builds: 318 asset files, 31.94 KiB upload. Not deployed |
| Browser checks | each file in `tests/e2e/`, run one at a time | 576 of 576 pass on the final code. One clean sequential run had one flaky timeout in `ask.e2e` (passed on rerun), see below |

Browser checks by suite (passed / total):

| Suite | Covers | Result |
|---|---|---|
| `tabs.e2e.mjs` (new in Stage 9) | Each of the five tabs, opened from the tab bar on a phone and from the Menu on a laptop, in English and Bahasa Melayu: label, heading, current-page mark, one h1, no sideways scroll, no console errors | 124 / 124 |
| `shell.e2e.mjs` | Shell, tab bar, header, language, theme, Home basics, offline notice | 40 / 40 |
| `nav.e2e.mjs` | Laptop Menu panel, header that hides while reading | 25 / 25 |
| `living.e2e.mjs` | Living cards, petrol cost calculator, pay against prices, Malaysia in numbers, BM and dark, data-down mode | 66 / 66 (see the 429 note) |
| `discover.e2e.mjs` | Malaysia in numbers and its charts, BM, unavailable states | 37 / 37 |
| `glance.e2e.mjs` | Home: Heads-up strip, card order, weather, petrol (with the 50-litre sentence), groceries, BM | 36 / 36 |
| `recap.e2e.mjs` | Since your last visit, Home card order, petrol Historical price chart, live clock | 22 / 22 (five checks updated, see Test changes) |
| `ask.e2e.mjs` | Ask RakyatLens answers, My Area answers, data-down mode | 50 / 50 (see the flaky note) |
| `locate.e2e.mjs` | Finding the state from the device location, the saved area | 28 / 28 |
| `alerts-laptop.e2e.mjs` | Heads-up strip on a laptop, two columns | 27 / 27 |
| `sheet.e2e.mjs` | The pop-up that opens each hero card | 20 / 20 |
| `quality.e2e.mjs` | Layout at 320, 390 and laptop widths, accessibility names and landmarks, keyboard, 44 px tap targets, Bahasa Melayu text | 45 / 45 |
| `pwa.e2e.mjs` | Manifest and icons, install, offline shell, saved copy, update prompt | 31 / 31 |
| `splash.e2e.mjs` | Start-up splash, dark splash, Malay splash | 25 / 25 |

Total: 576 of 576 browser checks pass on the final code.

## Coverage against the Stage 9 list

| Requirement | Where it is checked | Result |
|---|---|---|
| Every navigation item | `tabs.e2e`, `nav.e2e`, `shell.e2e` | Pass. All five tabs are clicked in both languages on a phone and a laptop |
| Every calculator | `living.e2e` (petrol cost: fill-up, trip, market, BUDI95 and own price; pay against prices), `ask.e2e` (fill-up answers) | Pass |
| English and Bahasa Melayu | `shell`, `living`, `discover`, `glance`, `quality`, `tabs`, `splash` | Pass |
| Light and dark themes | `shell`, `living`, `quality`, `sheet`, `splash` | Pass |
| My Area | `locate`, `ask`, `recap`, `alerts-laptop`, `glance` | Pass |
| Data-unavailable states | `living` and `ask` in data-down mode (the preview server answers 503), `discover` unavailable checks | Pass. This is simulated, not a real outage |
| Offline behaviour | `pwa.e2e` (service worker, offline reload, saved copy, banner) | Pass in headless Chromium |
| PWA install | `pwa.e2e` (manifest, icons, install prompt, standalone), `splash` | Pass in headless Chromium. Not tested on a phone |
| Desktop and mobile layout | 320, 390 and 1280 px in `quality`, `tabs`, `recap`, `shell`, `nav`; no sideways scroll checked | Pass |
| Browser console | Every suite collects console errors and page errors | Pass, apart from the 429 note below |
| Production build | Syntax, minify match and Wrangler dry-run, as above | Pass |

## Open failures

None on the final code.

Flaky, both from outside the app:

1. **`ask.e2e.mjs`, one timeout in a clean run.** The shared weather link ("will it rain", Sabah) waits for a live answer from Open-Meteo. In one sequential run that request did not return within 10 seconds. The suite passed 50 of 50 on two reruns. The 429 on Living (below) points to the same kind of third-party rate limit.
2. **`living.e2e.mjs`, one 429 response in the first Stage 9 run.** The console error said "Failed to load resource: the server responded with a status of 429". The suite does not filter 429 responses, and the URL was not captured. A rerun passed 66 of 66. The cause is likely a rate limit on a third-party request from this sandbox, but this was not confirmed.

Both are candidates for a retry or a filter if they return. Neither was changed in this pass.

## Test changes in this PR

- `recap.e2e.mjs`, "the card sits right after the petrol hero": the thin dividers between cards are now ignored. The
  check was written before the dividers (PR #58). `ask.e2e.mjs` already ignores them (PR #59).
- `recap.e2e.mjs`, petrol sparkline checks: replaced by checks for the Historical price chart that PR #54 added. The
  checks now confirm the chart line is drawn, the highest and lowest price are given in words, the chart has a text
  label, and hovering it shows the exact price. The reduced-motion check now looks at the chart line.
- `tabs.e2e.mjs`: new. Clicks each of the five tabs, on a phone and on a laptop, in English and Bahasa Melayu.
- `public/rl/views/home.js`: the petrol card shows the 50-litre sentence again, from `compareFuel`, in English and Bahasa Melayu. Owner decision, 14 December 2026. This is the only app change in this pass.
- `public/sw.js`: VERSION `rakyatlens-v121` and a changelog line, because a shell file changed.
- `tests/rl_nav.test.mjs`: pins the SW VERSION, so it moves to v121 with the bump.

## Known warnings (not failures)

- `esbuild` reports 17 "duplicate object key" warnings for `public/app.js`. That file is the original dashboard that
  `/explorer` still uses. The minify step still succeeds.

## Not tested

- Real iPhone and Android installs, an offline reload on a phone, accepting an update on a device.
- VoiceOver, TalkBack, switch control, Windows high contrast, 400% browser zoom, text enlarged to 200%.
- Live data. The browser checks use the preview server's sample data. The live site was not checked from here.
- Real network speed on a phone. Lighthouse was not run.
- The optional axe-core scan (`AXE=` in `quality.e2e.mjs`) was not run in this pass.
- Touch behaviour of the charts on a real phone. The checks use mouse pointer events.
- Native Bahasa Melayu review. The wording below is still unreviewed:
  - Tab name "Harian" for Living (alternatives: "Kos Hidup", "Sara Hidup"); "Teroka" was the old Discover name.
  - Status label "Sejarah" for Historical (for "history"; "Data lama" may read better), "Langsung" for Live.
  - Tagline "Malaysia, Lebih Berguna." (a translation of "Malaysia, Made Useful.").
- The Explorer at `/explorer` was not restyled or audited in this pass.

## How to run the checks

```bash
node --test tests/*.test.mjs                     # unit tests
python3 -m pytest tests -q                       # collector tests (needs pymupdf)
node --check public/app.min.js && node --check public/sw.js && node --check src/index.js
bash tools/minify_assets.sh && git diff --exit-code public/app.min.js public/styles.min.css
NODE_PATH=$(npm root -g) node tests/e2e/tabs.e2e.mjs   # browser checks: one file at a time, never in parallel
```

The browser files each start their own preview server on a fixed port, so run them one after another.
Use `--trace off` for any Playwright test runner unless you need a trace.

## How the PWA works

These rules still apply, from Stage 6, and were not re-measured in Stage 9:

| Part | Rule |
|---|---|
| App shell | `index.html` and `rl/*` are precached by `sw.js` and served cache-first. They change only when `VERSION` in `sw.js` changes. CI fails a shell change without a bump. |
| Updates | A new worker waits. The page shows "A new version of RakyatLens is ready" with Update and Later. |
| Figures | Never cached by the worker. The app keeps each figure's last good copy in `localStorage`, uses it only when the network fails, always labels it "Historical" with its date and time, and drops it when too old. |
| Location lookups | Matched to a state in the browser; the position is not stored. |
| Install | Manifest with 192, 512 and 512 maskable PNG icons. iOS gets a touch icon and the standalone tags. Chrome, Edge and Android get an Install button in Settings. |

Decision on record: the "saved data when offline" rule is implemented in the page, not in the service worker. A worker-level
copy of the data files once showed old exchange rates as current in the original project, and a worker cannot label what it serves.

## Remaining work

1. Install and use the app on a real iPhone and a real Android phone; check the maskable icon, the status bar colour and an update.
2. A VoiceOver and TalkBack pass on Home and Living.
3. A native Bahasa Melayu review of the list above.
4. Find the cause of the 429 if it returns, and decide whether the suite should filter it.
5. Load only the current language and calculator code on demand (saves about 50 KB on every screen).
6. Audit the Explorer at `/explorer`.
