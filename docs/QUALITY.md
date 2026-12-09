# RakyatLens: PWA and quality notes (Stage 6)

What was checked, how, what was changed, and what has NOT been tested. Written to be honest about limits: everything below ran in a
headless Chromium on a Linux machine, not on a real iPhone or Android phone.

## How the PWA works

| Part | Rule |
|---|---|
| App shell | `index.html`, `rl/*` and the brand icons are precached by `sw.js` under `rakyatlens-v<N>-shell` and served cache-first. They change only when `VERSION` in `sw.js` changes (CI fails a shell change without a bump). |
| Updates | The new worker installs and waits. The page shows a bar ("A new version of RakyatLens is ready", Update / Later). Update posts `skip-waiting`, and the page reloads once on `controllerchange`. Later hides the bar until the next visit. The page asks for a check when it returns to the foreground, at most every 30 minutes. |
| Figures | Never cached by the worker. Each figure's last good copy is kept by the app itself (`rl.saved.*` in localStorage), used only when the network fails, always shown as "Historical" with "Saved copy from <date and time>", and dropped once too old (per-source limits in `rl/meta.js`). |
| Location lookups | `/api/reverse`, `/api/geocode`, `/api/geoip` go straight to the network and are never stored. The new shell does not call them; the explorer does. |
| Weather | Open-Meteo is cross-origin and left to the browser; the last good reading is saved by the app for six hours. |
| Explorer | `/explorer`: network first with a 4 second limit, then the copy from the last visit. Its data calls fall back to the last good response, tagged `x-rl-cache: offline`. |
| Install | Manifest has 192, 512 and 512 maskable PNG icons, a vector icon, shortcuts, `id`, `scope`, standalone. iOS gets a 180 px touch icon and the standalone meta tags. Chrome/Edge/Android get an Install button in Settings; iPhone/iPad Safari get the Share > Add to Home Screen steps. |

Decision worth knowing: the "saved data when offline" rule that the roadmap flagged for owner approval is implemented only in the page (labelled,
dated, expiring), not in the service worker. A worker-level copy of the data files once showed old exchange rates as current in the
original project, and it cannot label what it serves.

## Automated checks that exist now

| Suite | Count | Run |
|---|---|---|
| Unit (`tests/*.test.mjs`, includes `rl_pwa.test.mjs`) | 132 | `node --test tests/*.test.mjs` |
| `tests/e2e/shell.e2e.mjs` | 39 | `NODE_PATH=$(npm root -g) node tests/e2e/shell.e2e.mjs` |
| `tests/e2e/living.e2e.mjs` | 56 | same pattern |
| `tests/e2e/discover.e2e.mjs` | 49 | same pattern |
| `tests/e2e/pwa.e2e.mjs` (real service worker, offline, update) | 30 | same pattern |
| `tests/e2e/quality.e2e.mjs` (a11y, layout, BM, keyboard) | 45 (+ axe with `AXE=`) | same pattern |

The browser suites are not part of CI (they need Chromium). The unit suite is.

## Accessibility

Checked in light and dark, English and BM, on all four screens at 390 px, plus 320 px:

- axe-core (WCAG 2.0/2.1 A and AA plus best practice): no violations. axe cannot compute contrast over the glass and gradient surfaces (it reports them as "needs review"), so contrast was measured separately: every visible text node was compared with the real rendered background (text hidden, screenshot sampled, 8th and 92nd percentile of the pixels behind it), with glass on and off. No pair failed 4.5:1 (3:1 for large text). `tools/brand/check_contrast.mjs` still checks the token pairs.
- Tap targets: every button, select, summary and block link is at least 44 px. Fixed: language and theme segments (40 px), header logo (32 px), Home "Change" link (23 px).
- 320 px: Settings overflowed by 8 px (theme control); fixed. No sideways scroll on any screen.
- Keyboard: skip link works, Tab reaches the tab bar with no trap, every focused control shows a ring (inputs show it on their field). Route changes move focus to the screen heading. Reduced motion: no looping animation and no transition over 50 ms; the chart animation is off.
- Names and landmarks: one `h1`, one `main`, every `nav` labelled, every control has an accessible name.

Not tested: VoiceOver, TalkBack, switch control, Windows high-contrast mode, 400% browser zoom on a desktop, and text enlarged to 200% on a 320 px phone (content overflows there; it works at 320 px with default text and at 390 px).

## Language (EN and BM)

- Both dictionaries have the same keys (about 600) and the same `{placeholders}`; the checks fail if one lacks a key. On every screen in BM, with all details opened, no `[missing_key]` and none of the common English interface words appear.
- Fixed: licence sentences ("see publisher terms", "free for non-commercial use") were English inside BM screens.
- Left as is, by design: licence names (CC BY 4.0), publisher names, product names from the data (for example "Livita With Honey (Botol)"), state and district names.
- The BM was written by an AI assistant. It is plain and consistent, but it has not been reviewed by a native speaker, and should not be described as native quality. Wording a reviewer should look at first:
  - Tab name "Harian" for Living (alternatives: "Kos Hidup", "Sara Hidup"); "Teroka" for Discover.
  - Status label "Sejarah" for Historical (it means "history"; "Data lama" may read better); "Langsung" for Live; "Tiada data" for Not available.
  - Tagline "Malaysia, Lebih Berguna." (a translation of "Malaysia, Made Useful.").
  - "Sekilas" (In brief), "Alat pantas" (Quick tools), "Memadankan" (matching) in the Ask note, "Tiada buat masa ini".
  - Long explanation paragraphs in Living and Discover (fuel, grocery, state comparison). They are accurate to the English but are literal in places.

## Performance and low bandwidth

Measured in headless Chromium with a throttled profile (about 80 to 130 KB/s, 300 ms latency, 4x slower CPU), cold cache, local server:

| | Before | After |
|---|---|---|
| Heading visible, Home | 5.2 s | 4.2 s |
| Layout shift, Home / Living / Discover | 0.089 / 0.385 / 0.119 | 0.001 / 0.001 / 0.000 |

- Changes: module preloads for the import graph (fewer sequential round trips), reserved height for the first card of each screen.
- Weight: the app's own code is about 315 KB uncompressed across 40 files, served without a build step (Cloudflare compresses text). Both languages' dictionaries (about 85 KB) and the Discover derivations (17 KB) are loaded on every screen because `i18n.js` and `data.js` import them statically. Loading only the current language and Discover's code on demand would save roughly 50 KB raw; it touches every screen, so it was left for a later pass (Stage 7).
- Data files are the larger cost (`series.json` 635 KB, `geo.json` 194 KB uncompressed in the repository copies). Settings loads `geo.json` only when a state is chosen. Compression and a trimmed `series.json` are collector and Worker work for Stage 7.
- Low bandwidth behaviour: every data request has a 12 second limit, then the screen says "We could not reach the data" with a Try again button, or shows the dated saved copy. Skeleton cards hold their space. Charts load only when opened. The app shell comes from the cache after the first visit, so a repeat visit needs no code download.

Not tested: Lighthouse (not available here), real 3G/4G on a phone, a low-end Android with real GPU limits, live data (the browser suites use the preview server's sample data with moved dates, and Open-Meteo may be blocked here).

## Remaining

1. Real devices: install on an iPhone (Safari, Add to Home Screen) and an Android phone (Chrome install), run an offline reload, accept an update, check the maskable icon crop and the status bar colour.
2. A VoiceOver and TalkBack pass on Home and Living.
3. Native BM review of the list above.
4. Store screenshots for the richer Chrome install dialog and iOS launch images. Not added: the preview data is sample data with moved dates and must not be shipped as a screenshot of the app. Take them from a deployment with real data.
5. `canonical` and `og:` URLs now point at the workers.dev address (Stage 7). Run `tools/set_site_url.py <url>` again if a custom domain is added.
6. Load only the current language and Discover code on demand (see Performance).
7. The explorer (`/explorer`) was not restyled or audited; it keeps its own service-worker behaviour.
