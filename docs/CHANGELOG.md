# Changelog

All notable changes to RakyatLens. Format follows [Keep a Changelog](https://keepachangelog.com/). The project has no
released version yet; everything is under Unreleased until the first deployment.

## [Unreleased]

### Changed (Home weather picture, service worker `rakyatlens-v145`)

- The Home weather card shows a small animated picture that matches the weather: a sun with slow rays, drifting clouds, mist, falling drizzle or rain, and a thunderstorm with a flash, with a moon at night (19:00 to 05:59 local). It uses the weather code the card already has, moves with transform and opacity only, and is still for reduced motion. The card text is unchanged.

### Changed (laptop header, service worker `rakyatlens-v144`)

- Laptop and desktop (42rem and wider): the header is a little bigger. The logo goes from 20 to 28 px tall, the EN | BM switch text from 15 to 16 px, and the bar from 51 to 59 px. The brand and the switch are 48 px tall. Phones are unchanged (47 px bar, 24 px logo).

### Changed (design pass, batch 3: Grocery, Calculations, Settings, setup guide, service worker `rakyatlens-v143`)

- Grocery: the "Prices recorded by government enumerators..." scope line stays on every card (it is the honest scope) but now reads as a quiet note with an edge bar instead of main text; headline tiles are tinted glass tiles; rows highlight under the pointer.
- Calculations: glossy step badges, a tinted worked example, and the button fills on hover. On a laptop the two cards are taller with a larger example figure, so the page is no longer mostly empty.
- Settings: selects get the same focus glow as the Ask box.
- Setup guide: one dot per step that stretches and fills, each step rises in, the success orb pops once. The "Step n of N" words stay.
- No new text, no data or behaviour changes.

### Changed (design pass, batch 2: Home, Discover, News, service worker `rakyatlens-v142`)

- Home: Quick tools rows highlight under the pointer, press in on touch and their arrows nudge; on a laptop the three sit side by side under thin lines. The weather temperature sits in a tinted panel that takes the spare height beside a taller card (no empty hole), and the "Your area" rows spread evenly between thin lines. On a phone, "Try asking" is one swipeable row instead of four stacked buttons, so the cards start higher.
- Discover: the heavy rule under each category fades out to the right, the number badge uses the glossy button gradient, and each category heading rises in as it scrolls into view (`reveal.js` also covers `.rl-dcat__head`).
- News: each topic is a see-through card with a gradient heading; rows highlight under the pointer. "Not available" boxes everywhere get a soft tinted panel.
- No data, text or behaviour changed; no new strings (so nothing new for Malay review).

### Changed (design pass, batch 1: foundation, service worker `rakyatlens-v141`)

- New background: a soft aurora of warm sand and electric blue (deep ink and blue in dark mode) on one fixed layer that drifts very slowly; still for reduced motion and Simple look. The page colour moved from `<body>` to `<html>` so the layer can sit between them; dark page colour is now `#0e0f14`.
- Cards are a see-through white (dark: charcoal) with a hairline edge, three-layer shadow and a mouse-only lift; solid again for Simple look, reduced transparency and more contrast. Larger, tighter page titles; new `.rl-eyebrow` label.
- Motion: new screen slides in from the side you are heading to; cards below the screen rise in as they scroll into view (`reveal.js`); the phone tab bubble slides between tabs; the active tab icon pops once.
- `--rl-text-3` and the unavailable chip text are slightly darker (`#50545e`) so hints stay AA over the stronger aurora. The contrast checker now also tests the see-through card colour over every aurora tint (234 pairs).
- Tests: `tests/rl_reveal.test.mjs`, `tests/e2e/motion.e2e.mjs` (18 checks); service worker pins moved to v141; the splash check follows the new dark colour.

### Removed (Home "Since your last visit" card, service worker `rakyatlens-v132`)

- The "Since your last visit" card is removed from Home at the owner's request, because it did not show anything about the reader. Its rules (`public/rl/recap.js`), its card (`public/rl/views/home-recap.js`), its unit tests and the saved `rl.visit` record are gone; Home no longer fetches figures just to remember them. The petrol price chart, the live clock and the other Home cards are unchanged. The text keys that only the card used are removed in English and Bahasa Melayu. A browser that still holds an old `rl.visit` record keeps it until "clear my saved data" is used.

### Changed (tourism and Living removed, service worker `rakyatlens-v128`)

- Tourism is removed from the app: the Discover tourism card and its category, the tourism answer in Ask, the tourism collector and its monthly workflow, `tourism.json`, the Worker route and the KV upload entry. The hotel survey (also a Tourism Malaysia dataset) went too: its collector, workflow, `hotel.json` and Worker route.
- The Living screen is removed: its route, its tab and its view. Inflation (headline CPI, and your state as a rate) and household income (national, and your district where the data has it) moved to Discover's Economy category. The calculators are on Calculations, grocery prices on Grocery, and the petrol card on Home. "Malaysia in numbers" was already on Discover, so the copy on Living is gone.
- Old links keep working: `#/living?topic=fuel` opens Home, `#/living?calc=…` opens Calculations, `#/living?topic=groceries` opens Grocery, `#/living?topic=inflation` and `#/living?topic=income` open Discover, and `#/calculations?topic=…` opens Discover.
- Five tabs: Home, Discover, Grocery, Calculations, Settings. The app shortcut "Living costs" is now "Calculations".


### Added (alerts and the setup guide, service worker `rakyatlens-v121`)

- Setup guide after the splash screen (`rl/setup-guide.js`): asks to allow the location (or lets the person pick the state), then to allow notifications. On iPhone and iPad in a browser tab it first shows how to add the app to the Home Screen, because iOS only allows alerts there (iOS 16.4 or later). Shown once; Settings > Alerts can run it again.
- Alerts for the Heads-up card's urgent states: a river gauge at Danger, a thunderstorm, rain falling or very likely, and any official MetMalaysia land warning that names the state. Each notification says what it is about in its title and body, in the person's language, with the Heads-up card's own sentences (`rl/alerts.js`, `rl/i18n/alerts.*.js`). Tapping it opens Home on the Heads-up card.
- Real push with the app closed: Web Push from the Worker on a free cron trigger (`src/push.js`, `src/alerts-cron.js`), RFC 8291 encryption and VAPID with Web Crypto only (no library, no paid service, no account). Needs one secret, `VAPID_KEYS` (`tools/gen-vapid.mjs`). Until it is set, alerts fall back to showing while the app is open (`rl/alerts-local.js`).
- Settings > Alerts card (`rl/views/alerts-card.js`): status, turn on or off, send a test alert (through the server when push is on), run the guide again. "Clear my saved data" also deletes the device's record on the server.
- Four icons (bell, bell-ring, share, square-plus) added to the sprite.
- Tests: `tests/worker_push.test.mjs` (17: RFC 8291 example reproduced, independent decryption, routes, cron, batching, dedupe), `tests/rl_alerts.test.mjs` (18: rules, wording EN and BM, platforms, push client, service worker handlers), `tests/e2e/setup.e2e.mjs` (43 browser checks).

### Fixed and changed (Stage 7: final verification, see VERIFICATION.md)

- Groceries card said "not available" on real collector output (null basket index for the month still being collected). Fixed by PR #10/#11; this PR adds a second regression test.
- `/explorer` and `llms.txt` no longer carry the original product name; the explorer's social image points at the new brand image. `tools/make_og.py` text updated.
- `tools/collect_fids.py` no longer has a default flight-board key; it needs `FIDS_API_KEY` or stops with a message.
- Canonical, Open Graph, sitemap and robots URLs set to the workers.dev address (were the `rakyatlens.example` placeholder).
- Removed the unknown `battery` feature from `Permissions-Policy` (Chrome logged a warning on every page).
- Service worker `rakyatlens-v98`.
- Worker: `assets.run_worker_first` is now a path list instead of `true`, so static files (the app shell, modules, icons) no longer count as Worker requests (about 47 down to 3 for a first visit). Test added that fails if a Worker route is missing from the list.

### Added (Stage 6: PWA and quality)

- Update prompt: a new service worker installs in the background and waits; a bar says "A new version of RakyatLens is ready" with Update and Later. Update asks the waiting worker to take over and reloads once. Nothing switches by itself, so nobody is moved between two builds mid-task (`rl/pwa.js`, the bar in `index.html`). The app checks for a new version when it comes back to the foreground, at most every 30 minutes.
- Settings > "Install and offline": says whether the app opens without a connection, offers the browser's Install button where there is one (Chrome, Edge, Android), shows the Share > Add to Home Screen steps on iPhone and iPad Safari, and says so when already installed.
- Manifest: no forced portrait, `display_override`, `dir`, three shortcuts (Living, Discover, Settings). iOS standalone and status bar meta tags added.
- Modules the first screen needs are listed as `modulepreload`, so a slow connection fetches them in parallel instead of one level at a time (about one second saved to the first screen on a throttled phone profile).
- The first card of Home, Living and Discover keeps its loaded height while it loads, so the page no longer jumps (layout shift on a slow phone profile: 0.09 / 0.38 / 0.12 before, about 0.001 after).
- Tests: `tests/rl_pwa.test.mjs` (14 cases: worker rules, update flow with a fake browser, preloads against the real import graph, manifest, strings, tap targets), `tests/e2e/pwa.e2e.mjs` (30 browser checks with a real service worker: install, offline shell, saved copy, update bar, nothing sensitive cached) and `tests/e2e/quality.e2e.mjs` (45 browser checks: tap targets, landmarks, names, 320 px, layout shift, keyboard, focus ring, reduced motion, BM completeness; optional axe-core scan).

### Changed (Stage 6)

- Service worker `rakyatlens-v96` (was `mygov-v95`; the old caches are deleted on activation). The app page is served cache-first from the versioned cache, so it opens at once and offline and always matches its own modules; `/explorer` is network first with a 4 second limit. Install now fails (and retries on the next check) if any non-icon file cannot be fetched, instead of activating a half-filled cache. `skipWaiting` is no longer automatic.
- The worker never stores `/api/reverse`, `/api/geocode` or `/api/geoip` (a person's coordinates or place name), and never keeps an HTML fallback page under a script's address.
- Segmented buttons (language, theme) and the header logo link are 44 px tall; the Home "Change" link is a 44 px target; the theme control no longer overflows a 320 px screen.
- Licence text ("see publisher terms", "free for non-commercial use") is translated; licence names such as CC BY 4.0 stay as they are.

### Added (Stage 5: Ask RakyatLens, comparisons, sharing, My Area)

- **Ask RakyatLens** on Home, replacing the keyword router that only opened another screen. `rl/ask.js` reads a question with fixed word lists (English and Bahasa Melayu, typo tolerant: words of five letters or more may be one edit away, short words must match exactly so "hot" never matches "hotel"; a fixed typo is reported). `rl/ask-answer.js` builds the answer from the data layer. `rl/ask-view.js` shows it under the box with source, period, coverage and update date, the status chip, links to the full card, a share button and a "Rule-based answer, not AI" note. The question is kept in the address, so a refresh, a language switch or a shared link answers it again.
- Intents: petrol price; **fill-up cost** ("how much to fill a 50-litre tank", "isi 40 liter": litres taken from the words, worked out exactly, shown as a labelled calculation with both the market and BUDI95 totals, never claiming who qualifies; "a tank" with no number uses 50 litres and says so; under 1 or over 500 litres is refused politely); inflation and whether the rate moved; **which state is cheaper** (says plainly there is no cost-of-living measure by state, then shows what is supported: the single national petrol price, each named state's inflation as a rate of change and never as a price level, grocery levels by district, and the state comparison); state comparison; "what is happening today" (a short summary of petrol, inflation, jobs, the next holiday and the weather for the saved state, each line with its own source and period; missing sources are named, never filled in); weather; population; jobs; GDP; household income; pay against prices; groceries; tourism; new vehicles; settings; help. Things the app has no data for (buses, flights, exchange rates, floods and so on) get an honest "not covered yet" answer, and an unknown question gets "I can't answer that yet" with eight suggested questions.
- If a source is missing or too old the answer says so and shows no number. Answers never throw: a failing data call becomes an "unavailable" answer.
- **Sharing** (`rl/share-ui.js`, one button for everything): native share sheet, else copy text and link, else the text is shown to copy by hand. Added to Ask answers, the Home and Living petrol cards and the Living inflation card (a key-insight text with source and date). The links open the right place: the petrol calculator with the same litres, Discover with the compared states selected, a topic card (`#/living?topic=inflation`), or the same question (`#/home?ask=...`, with `&st=` carrying a state that came from My Area so the link shows the same state).
- **My Area** (`rl/area-priority.js`): with a saved state, the cards that use it come first, and nothing is hidden. Home gets a "Your area" card (the state's inflation as a rate, the state's population, the district's population only if the district is in the data; a federal territory says it has no districts; a saved district that is not in the data gets no figures) followed by the weather; with no state the weather invitation moves below the economy. Living puts state inflation, district income and district groceries right after petrol prices. Discover puts Compare states and Districts right after population. Living and Discover say which place put those cards first.
- Text: `rl/i18n/ask.en.js` and `ask.ms.js` (keys `aq_` and `ar_`); the BM wording needs a native speaker's review.
- Tests: `tests/rl_ask.test.mjs` (20 cases: reader table in both languages, typos and false matches, litres and states, every suggested question, answers from a fake network, outage, no `undefined`/`NaN` text, share links, My Area order and district support) and `tests/e2e/ask.e2e.mjs` (53 browser checks: fill-up and its shared link, state comparison and its shared link, petrol and inflation sharing, "cheaper state", typos, BM and dark at 320 px, outage, My Area order on Home, Living and Discover).
- Service worker `mygov-v95` precaches the new modules.

### Changed (Stage 5)

- The Ask box answers on Home instead of navigating to Living, Discover or Settings. `routeQuestion()` is kept (it now wraps the new reader) for links and tests. The unused strings `ask_nomatch` and `ask_weather_here` were removed.
- The share styles moved from `living.css` to `app.css` so Home can use them, and the manual-copy box now really stays hidden until needed (it was shown empty because a `display: block` rule overrode `hidden`).
- Browser tests `shell.e2e.mjs` and `discover.e2e.mjs` were updated for the Ask box answering in place.

### Added (Stage 3B: Living screen)

- Living (`rl/views/living.js`, replaces the placeholder): petrol prices (market RON95 and BUDI95 side by side, dated, weekly history, no eligibility claim), petrol cost calculator (a fill-up or a trip; the price is the market price, the BUDI95 price, or one the person types), inflation (headline year-on-year, plus the chosen state's rate as a rate over time only), household income (national median and mean; the chosen district's median), "Is pay keeping up with prices?" (an estimate from official income and prices, and a calculator for the person's own pay), and grocery prices (fixed-basket change over time, one item's national price by month, and a district price-level comparison with the lowest-basket shops, always with the data date).
- Three kinds of figure are marked and never mixed: an "Official figure" tag, a "You entered" tag, and the amber "Estimate" chip. Every statistic carries source, period, coverage and last updated, and an "Explain this" panel (what it means, why you might care, how it compares) written from fixed rules in the dictionaries; the comparisons are picked by rules in `rl/derive-living.js`, never generated.
- Grocery honesty rules (see DATA_SOURCES.md): the data has no date per shop or per price, so only the month and the "data up to" date are shown; a shop list is called "lowest basket price level in the data", never "cheapest today"; a district is compared only with at least 100 basket items and 3 shops; the month still being collected is left out of the basket change and shown apart. There is no cost-of-living score or ranking of states.
- Native share for calculator results (`rl/share.js`): the phone's share sheet, else copy of the result and link, else the text shown to copy by hand. A petrol link restores its inputs; the pay calculator's link carries no amounts.
- Home: the quick-tool links no longer say "Soon" and open the calculators (`#/living?calc=fuel` and `calc=pay`); a question routed to Living scrolls to its topic.
- Data layer: `fuelDetail`, `cpiDetail`, `income`, `groceries`, `stateCpi`, `districtIncome`; two new sources (household income, grocery prices) registered in `meta.js`, listed in Settings > Data sources, with their own age limits. EN and BM text in `rl/i18n/living.en.js` and `living.ms.js` (keys start with `lv_`).
- Tests: `tests/rl_living.test.mjs` (derivations on the real cold-start files and synthetic cases, calculators, share fallbacks, text keys, honesty wording, wiring) and `tests/rl_living_data.test.mjs` (data layer with a fake network), and `tests/e2e/living.e2e.mjs` (56 browser checks: both languages, light and dark, empty data, shared links, share fallbacks, tap targets, CSP). The preview server now serves sample grocery data too.
- Service worker `mygov-v94` precaches the new modules.

### Added (Stage 3B: Discover)

- Discover screen (`rl/views/discover.js`) replacing the placeholder: seven short cards (population, the economy, jobs, compare states, districts, tourism, new vehicles). Each opens with one plain sentence and one comparison line, then its source line (source, period, coverage, last updated, with the Historical label when older than expected), then **Explain this** (what it means, why you may care, how it compares: written rules, no AI, only what the dataset holds), **See the chart** (Chart.js loaded on demand; light and dark; text alternative and table) and **Share** (native share sheet, else copy the link, else show it).
- State comparison uses the states the person picks (up to 4; their My area state is preselected) and shows people, change in a year and share aged 65+ with a trend chart; with one state it ranks it among the 16. District list for any state, biggest first. No cost-of-living claim anywhere; the screen says so.
- Deep links: `#/discover?topic=gdp`, `?states=selangor,johor`, `?dstate=perak`. The Ask box now sends population, states, GDP, jobs, tourism and vehicle questions to the right card.
- Data layer: `population`, `states`, `gdp`, `labour`, `vehicles`, `tourism`, `districtPopulation` with freshness rules per source (see DATA_SOURCES.md), the same saved-copy-only-when-offline rule as Home. Six new rows on Settings > Data sources.
- Tests: `tests/rl_discover.test.mjs` (14 cases: derivations, explain rules, topic and address parsing, share fallbacks, freshness through a fake network, EN/BM text) and `tests/e2e/discover.e2e.mjs` (49 browser checks: cards, explain, charts, state limit, districts, share, deep link, BM and dark, outage, 320 px, reduced motion). The preview server now also serves sample tourism data and more months of jobs data.
- Five more Lucide icons (briefcase, plane, chart-column, scale, lightbulb).

### Changed (Stage 3B)

- Service worker `mygov-v93` precaches the Discover files (Living follows as `mygov-v94`). `rl/i18n.js` merges the Discover strings from their own files. `rl/ask.js` splits the old "economy" intent into GDP, jobs, tourism and transport. Settings > Data sources lists 12 sources.
- `legend_estimate` no longer says the calculators are "coming soon". The Settings data-sources list shows the two new sources next to the others.

### Known gaps (Stage 3B)


- The tourism collector is off in the core set, so the Tourism card shows "not available" on a fresh deployment until it is switched on.
- Discover leaves out district income, poverty and inequality: `geo.json` does not record the survey year, so they cannot be dated. Living shows the district median income as "latest survey wave", without a year. Public transport (GTFS, KTMB ridership) stays in the Explorer.
- Bahasa Melayu text was written by the assistant and needs a native-speaker review.

### Added (Stage 3A: app shell, Home and Settings)

- New app shell at `/` (`public/index.html` plus ES modules in `public/rl/`): floating glass tab bar (Home, Living, Discover, Settings), hash router (`#/home` and so on, optional `?topic=&q=`), EN | BM switch in the header, light, dark and auto theme, "Simple look" (glass off), reduced-motion support, and an offline banner. No framework, no build step; `boot.js` applies the saved theme and language before first paint.
- Home: greeting and chosen state; "Ask about Malaysia..." box (rule-based keyword routing in English and Bahasa Melayu, it says it is not AI, and for now only chooses the screen); petrol hero card showing the market RON95 price and the BUDI95 price side by side with the effective date and the weekly change; weather for the state capital (Open-Meteo); "In brief" card with inflation, unemployment rate and next public holiday; quick-tool links (marked Soon).
- Settings: language, theme, Simple look, state and district (saved in this browser, no GPS, district offered only where the district dataset has it), data sources and methodology (per-source publisher, licence, coverage, last updated, with a legend of the status labels), about and credits, privacy, and a two-tap "clear saved data".
- Data layer (`rl/data.js`, `rl/derive.js`, `rl/meta.js`): every figure comes back as `{value, status, meta}` with source, observation date and collection date. Freshness is judged on the date a figure is about: past a source's limit it is shown as Historical with its date, past a longer limit it is not shown at all and the card says why. The last good copy is kept in the browser and used only when the network fails, always labelled "Saved copy from ...".
- Living and Discover are placeholders with their routes and tabs in place (`rl/views/soon.js`; swap the entry in `ROUTE_VIEWS` in `rl/app.js` to build them). Discover links to the explorer.
- Tests: `tests/rl_derive.test.mjs`, `rl_data.test.mjs`, `rl_core.test.mjs` (freshness rules, data layer with a fake network, store, router, question routing, EN/BM key parity, service-worker precache list, icon and CSP rules), new Worker cases for `/` and `/explorer`, and a browser suite `tests/e2e/shell.e2e.mjs` (run by hand; needs Playwright; includes a real offline reload through the service worker). `tests/e2e/preview_server.mjs` serves the app locally with sample dates for a visual check.
- 14 more Lucide icons in the sprite (weather, calendar, lock and others).

### Changed (Stage 3A)

- The original dashboard moved from `public/index.html` to `public/explorer.html` and is served at `/explorer` (noindex), linked from Settings > About and from Discover, and its logo links back to the app. The dashboard code (`app.js`, `styles.css`) is untouched.
- Worker: the SEO snapshot splice (and fold/brief handling) now applies to `/explorer`, not `/`. `/` is served straight from assets with no KV read. `/explorer`, `/explorer/` and `/explorer.html` all serve the same document.
- Service worker `mygov-v92`: precaches the new shell only (the explorer's files are cached on first visit); navigations are cached per page instead of all under `/index.html`.
- Web manifest renamed to RakyatLens with the new icons (including a maskable one) and light colours.
- CI: the "bump the service worker VERSION" rule now also covers `public/explorer.html` and `public/rl/` (except the style guide).
- `tools/embed_seo.py` and `tools/prerender_shells.py` read and write `public/explorer.html`; `tools/set_site_url.py` also rewrites it.

### Known gaps (Stage 3A)

- Holidays depend on the `HOLIDAY_API_BASE` repository variable; unset, the holiday line is simply left out.
- Bahasa Melayu text was written by the assistant and needs a native-speaker review.
- Weather is a forecast model for the state capital; official MET warnings are not shown yet.
- Licence and attribution wording is still the portal's stated CC BY 4.0 and has not been confirmed per publisher.

### Added (Stage 2B: identity, design system, docs)

- Brand: RakyatLens mark (a ring of eight people around an open lens with a blue focus star, on a bright pearl rounded tile), horizontal logo in light and dark variants, favicon, app icons (192, 512, maskable 512, Apple touch 180, favicon 32), and a 1200 x 630 social card, all under `public/brand/`. Tagline "Malaysia, Made Useful."; the logo is original and uses no government symbols or the original site's branding.
- Design tokens (`public/rl/tokens.css`): warm off-white and soft-charcoal neutrals with one electric blue accent and a blue hero card; layered glass and gloss; large radii; rounded heavy numerals; system-font type scale; spacing, radii and 48 px touch size; light, dark and system themes; frosted-glass tokens; motion tokens with reduced-motion overrides; status colours for live, latest, historical, estimate, warning and unavailable.
- Shared components (`public/rl/components.css`): glass surface with opaque fallback, cards, hero card, stat, buttons, EN/BM and theme segmented control, status chips, search field, tab bar, offline banner, skeleton, and four small animations.
- Self-hosted Lucide icon subset (`public/rl/icons.svg`, 43 icons at the time, ISC licence in `public/rl/LUCIDE-LICENSE`).
- Live style guide (`public/rl/styleguide.html`) with working language, theme and "Simple look" switches.
- Tools: `tools/brand/check_contrast.mjs` (152 WCAG contrast checks), `build_icons.mjs`, `build_logos.py`, `make_wordmark.py`, `build_icon_sprite.py`.
- Docs: PRODUCT, FEATURES, ARCHITECTURE, DATA_SOURCES, ROADMAP, CHANGELOG, STYLE_GUIDE.

### Changed

- Brand wired into the app: new favicon, app icons (including a maskable one, now precached), Apple touch icon and social card replace the old files under `public/`; `manifest.webmanifest`, the page title, description, Open Graph and Twitter tags, the structured-data names and the Apple web-app title now say RakyatLens; service worker cache version bumped to `mygov-v92` so installed copies refresh. The visible header text and install label still read "Malaysia at a Glance" until the Stage 3 shell replaces them.
- `README.md` rewritten for RakyatLens (what it is, independent and not a government service, credit and link to the original MIT project, documentation index, how to run, honest limits). The upstream README is kept unmodified, with a note, at `docs/ORIGINAL_README.md`.
- Palette revised after owner feedback: from navy/teal/emerald, to flag-colour blue, yellow and red, to electric blue, indigo, coral and yellow, then to black and white (the owner's request), which the owner found gloomy; finally neutrals plus one electric blue accent, chosen from 2026 UI colour guidance at the owner's request. Status chips now differ by icon, word and edge style instead of colour.
- Look revised twice after owner feedback ("looks old"): larger radii, floating glass tab bar with an active bubble, layered shadows, aurora background, gradient hero card with glass chips, glossy primary buttons, rounded heavy numerals, springy press feedback.
- Logo redesigned twice after owner feedback: from a generic magnifier, to an "R" whose bowl is a lens, to a faceless person holding a magnifying glass, to a cute round-faced character with a magnified eye, to a person with an aperture-lens head, and now a ring of people around an open lens on a pearl tile with a blue star, inspired by a reference picture the owner shared (all the owner's requests).

### Notes

- Nothing in the original application code was edited. The new files sit beside it and are not yet linked from the app.
- The Inter typeface (SIL Open Font Licence) was used only to draw the outlined wordmark; no font is loaded by the app.

## 2026-12-09

### Added

- Stage 1 repository audit (`docs/AUDIT.md`).
