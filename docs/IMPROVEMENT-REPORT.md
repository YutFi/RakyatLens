# RakyatLens: Improvement report (Stage 1 audit, experience and visual transformation)

Date: 2026-12-14. Base: `origin/staging` (0ced24a). Branch: `claude/project-thread-d9n4m1`.
This is an audit only. No application code, data, collector or workflow was changed.

## 1. What was checked, and how

| Area | How | Result |
|---|---|---|
| Docs | Read README, PRODUCT, FEATURES, ROADMAP, ARCHITECTURE, QUALITY, DATA_SOURCES, STYLE_GUIDE (headings) | Several documents describe an older app (see section 3) |
| Code | Read `public/rl/app.js`, `router.js`, `nav.js`, `index.html` tab bar, `views/calculations.js`, `views/calc-facts.js`, `views/soon.js`, `version.js`, `components.css` and `app.css` breakpoints, `wrangler.jsonc`, `src/index.js` routes, `.github/workflows/ci.yml` | Structure is clear; a few dead or stale parts (section 3) |
| Unit tests | `node --test tests/*.test.mjs` run in the sandbox | **234 of 234 pass** |
| Live app, text | Opened the live Worker in the owner's device browser and read the text of Home, Living, Grocery, Calculations and Settings | Reflects the code above; details in section 2 |
| Live app, visual | One laptop-width screenshot of Home (scaled, dark theme) | Not enough for layout judgement; a full screenshot matrix is part of the testing stage |
| Not run | pytest, the browser suites (`tests/e2e/*`), the no-undef lint, the Playwright screenshot matrix at 390, 768, 1280 and 1440 px | Not claimed as passing |

## 2. The app as it is now

Five tabs (`public/rl/router.js`, `public/index.html`): **Home, Living, Grocery, Calculations, Settings**.

| Screen | What it shows today | Observation |
|---|---|---|
| Home | Greeting, Ask box with suggested questions, Heads-up card (official warnings, river and air alerts when they apply), petrol card (RON95 market price and BUDI95 price, dated, with an 8-week range), grocery card (basket change, biggest rises and falls), "In brief" (CPI, unemployment), weather (asks for a state), quick tools | Strong base. The Ask box sits above the Heads-up card, so the most urgent item is second. There is no "Malaysia today" overview card and no single daily statistic with an explanation |
| Living | Two cards only: inflation, household income (national median and mean) | Thin. Petrol moved to Home, calculators to Calculations, grocery to Grocery. Living no longer works as a toolkit; it is a two-card page |
| Grocery | Basket index card (marked "Estimate"), biggest rises and falls, price of one item, district price levels | Full set of grocery views. The basket index is a published statistic but is labelled "Estimate"; the status word should be checked against the honesty rule in PRODUCT.md |
| Calculations | Petrol cost calculator and pay-against-prices calculator as hero cards, then "Malaysia in numbers" (population, GDP, jobs, compare states, districts, tourism, new vehicles) | Discover's content now lives here. Its footer still says "What Discover does not show" and the tab title says Calculations. Tourism has no value and no reason shown on the card in the live text |
| Settings | Language, theme, simple look, state and district, sources, install and offline status, privacy, "Version 0.3.0" | Offline copy says "Offline use is not set up yet" on the live site. QUALITY.md says offline works. Needs a check on a real installed app before anything changes. The version string is out of date (sw.js is `rakyatlens-v117`) |

Routing: `#/discover` now opens Calculations. `#/living?topic=fuel` opens Home. Old links still work.

## 3. Gaps between documentation, code and live app

1. **Discover is no longer a tab.** README, FEATURES, ARCHITECTURE and STYLE_GUIDE section 13 still describe a Discover screen with categories. `public/rl/views/soon.js` is dead code (nothing imports it). `tab_discover`, `title_discover` and `soon_discover` strings remain in `i18n/en.js`. The brief's "Discover categories" stage is therefore a decision, not a small change (see section 6).
2. **`index.html` preloads Discover modules on every first load** (`discover.css`, `discover-data.js`, `discover.js`, two i18n files). Calculations still needs `discover.js`, but the Discover-only chart code is loaded on demand. Worth measuring on a slow phone.
3. **ROADMAP.md** shows Stage 4 "Not started", but fuel, grocery, CPI, weather, calculators and My Area are all live. ROADMAP, FEATURES and CHANGELOG need a status pass.
4. **QUALITY.md test counts** (132, 56, 49, 30, 45) are from an earlier stage; the unit suite is now 234.
5. **Version string** in `public/rl/version.js` is `0.3.0`, and the service worker is `v117`. They should move together.
6. **Worker still carries disabled-feature code**: `/api/fids` (gated on `FIDS_API_KEY`), `/api/rapid`, `/api/rapid-alerts`, `/api/bnm`, `/api/quakes`, `/api/gtfs`. These routes are not reachable from the new app. They can stay if the collectors stay off, but the docs should say so, or they should be removed in a dedicated change.
7. **Breakpoints**: the laptop layout starts at 42rem (672 px), so a 768 px tablet gets the laptop nav and the 2-column grid. No tablet-specific layout exists. The brief asks for one.
8. **Branch state**: `main` and `staging` have identical trees (`git diff` is empty). `main` has two merge commits (`Staging #60`, `#61`) that `staging` does not contain. This is history only, not content, but it will confuse the next promotion PR.

## 4. Findings against the brief's ten areas

### 4.1 Existing working features
Home briefing, petrol (both prices, dated), grocery basket and districts, inflation, household income, pay calculator, petrol calculator, Ask (rule-based, EN and BM), weather, state and district choice saved in `localStorage`, EN/BM, light and dark, simple look, install and update prompt, honest data states (live, latest, historical, estimate, official warning, unavailable), share on cards, offline shell in the service worker, the Explorer at `/explorer`.

### 4.2 Incomplete or missing
- Environment category: none (AQI and river levels appear only in the Heads-up card).
- Transport and vehicles: only new-vehicle registrations. Public transport (GTFS) is in the Explorer only.
- Tourism: the card shows "not available" because the collector is off.
- "Malaysia today" overview with one insight and a timestamp: not present as a distinct block.
- Daily discovery (one interesting statistic and why it matters): not present.
- Quick actions as a visible group: only a small "Quick tools" list at the bottom of Home.
- Living as a toolkit: two cards.
- Tablet layout.
- Offline status copy (verify).

### 4.3 UI inconsistencies
- Discover naming remains in Calculations ("What Discover does not show").
- Grocery basket labelled "Estimate", petrol and CPI labelled "Latest". The label rule needs one check.
- Ask box above the Heads-up strip.
- Settings version string.
- Home heading order: "Good afternoon" then the Ask box, then Heads-up, then petrol, then groceries, then "In brief" (CPI and unemployment), then weather, then quick tools. Weather is far down although it is the first thing many people check.

### 4.4 Visual hierarchy
Cards are consistent, but almost all are the same kind of card with a big number. The petrol and Heads-up cards are the strongest. Everything else competes at one level. The brief's "answer first" principle is met in the copy, but the page does not yet have a clear first screen (no single headline for the day).

### 4.5 Unnecessary complexity
- Four overlapping ways to reach prices (Home petrol, Living, Calculations, Grocery).
- Calculations mixes calculators and general statistics.
- Dead `soon.js` and unused Discover strings.
- Worker routes for disabled features.

### 4.6 Missing interactions
- Heads-up and petrol are the only cards with a clear "what does this mean" expansion on the first screen; other cards use "Explain this" in pop-ups.
- No pull-to-refresh or visible refresh control; the data time is shown instead.
- Calculator results update when inputs change, but there is no result animation or number transition (brief item 7).

### 4.7 Performance
- 15 or more `modulepreload` and stylesheet links in `index.html`, including Discover modules on every visit.
- Grocery photos (`public/rl/grocery-photos`, about 250 small WebP files) and two large static JSON files in `public/` (`series.json` about 635 KB, `geo.json` about 194 KB) are cold-start copies, not deployed. Check the real transfer size on a phone before optimising.
- Chart.js is loaded on demand only for Discover charts; Calculations charts depend on it.

### 4.8 Mobile and desktop
- Phone: the floating tab bar exists. Real-phone testing has not been done (QUALITY.md says so).
- Laptop: floating Menu button and a hiding header.
- Tablet: no dedicated layout.
- Full HD: 2-column card grid on laptop, no 3-column option on the main screens.

## 5. Constraints this plan keeps

- Plain HTML, CSS and JavaScript. No framework, no build step, no paid service, no new collector.
- Electric blue accent, warm neutrals, light glass header, reduced motion respected.
- Every figure keeps its source, date, coverage and status. Nothing is invented.
- Service worker `VERSION` bumped with any shell change (CI enforces this).
- Nothing merged into `main`. Merges into `staging` only when Yutfi says so.

## 6. Proposed plan (Stages 2 to 9, reconciled with what exists)

Most of the brief's end state already exists in some form. The stages below are the remaining work, so each one is smaller than the brief suggests.

| Stage | Work | Depends on |
|---|---|---|
| 2 Visual system | Card and motion language in one place (`tokens.css`, `components.css`); a Discover-style category header; fix the Discover naming; no visual change to the header or accent | Coordinate with the card-design thread before touching `components.css` |
| 3 Home briefing | "Malaysia today" block with one insight and a timestamp; Heads-up moved above the Ask box; weather moved up; quick actions as one row; one daily statistic with its explanation (rule-based, sourced) | Decision 1 below |
| 4 Living toolkit | Living becomes the everyday toolkit: fuel history, pay check, inflation, household income, grocery entry point; calculators stay on Calculations or move here | Decision 2 below |
| 5 Discover categories | Economy and Jobs, Population and Society, Transport and Vehicles, Tourism, Environment, State Comparisons as headed sections; charts only where they help | Decision 1 below |
| 6 My Area | Use the saved state and district at the top of each screen; no new data | Existing `area` code |
| 7 Motion | Entrance, sheet and number transitions already partly exist; add skeletons and calculator feedback; keep reduced-motion rules | Stage 2 |
| 8 Mobile, tablet and desktop | Tablet layout (768 to 1024 px), Full HD grid, safe-area checks; screenshots at 390, 768, 1280 and 1440 px in light and dark, EN and BM | Stages 2 to 7 |
| 9 Testing and docs | Run pytest, all browser suites, no-undef lint, screenshots; fix the docs in section 3 | All |

Each stage is one pull request into `staging`, with its own service worker bump.

## 7. Decisions needed from Yutfi

1. **Discover**: keep it folded into Calculations, or bring back a Discover tab with the six categories? A tab makes the brief's category layout possible without crowding Calculations. Recommended: a Discover tab for the categories, with the calculators kept on Calculations.
2. **Living**: rebuild as the everyday toolkit, moving the two calculators there and keeping Calculations for the statistics? Or keep the current split? Recommended: rebuild Living, because a two-card tab is the weakest screen.
3. **Heads-up above the Ask box**: confirm the order: Heads-up, then "Malaysia today", then petrol, then the Ask box.
4. **Offline wording**: is offline support meant to work (QUALITY.md) or not yet (Settings)? This needs a test on an installed phone app.
5. **Grocery basket status**: "Estimate" or "Latest"? The index is a published statistic, so "Latest" seems right unless it is a derived figure.

## 8. Open risk

The "Modernize card design with motion" thread (session cse_01SEzn6yWArDwrGKEo2AMKet) overlaps Stages 2 and 7. This report does not contact it. Stage 2 needs the coordinator to arrange the hand-off before `components.css` or `tokens.css` changes.
