/* RakyatLens service worker: versioned app-shell precache, offline shell, update prompt.
 *
 * What it does, and what it deliberately does not do:
 *   - The app shell (index.html, public/rl/*, brand icons) is precached under a versioned cache name and served
 *     cache-first, so the app opens instantly and offline. It changes ONLY when this file's VERSION changes, so the
 *     page, its modules and its stylesheets are always one consistent build. CI fails a change to the shell without a
 *     VERSION bump.
 *   - A new version installs in the background and WAITS. The page shows "A new version is ready" and the person
 *     chooses when to update (the page posts "skip-waiting", then reloads once on controllerchange). The old version
 *     keeps working until then, so nobody is switched mid-task or mixed between two builds.
 *   - Figures (slow.json, series.json, geo.json, prices.json, Open-Meteo, ...) are NEVER cached here. The
 *     app keeps the last good copy of each figure itself (rl.saved.* in localStorage), uses it only when the network
 *     fails, and labels it "Saved copy" with its date. Caching them in the worker as well would show a stale number
 *     with no label (the original project shipped that bug once: see v-history below).
 *   - Location lookups (/api/reverse, /api/geocode, /api/geoip) carry a person's coordinates or place name, so they are
 *     never stored by this worker.
 *   - api.data.gov.my enforces a low request limit, so the explorer's data calls are network-first with the last good
 *     copy as the offline fallback, never stale-while-revalidate (which would double request volume).
 */
/* BUMP whenever /index.html, /app.js or /styles.css changes. Since v15 they are precached
   SHELL_ASSETS served cache-first, so without a bump a returning visitor keeps
   running the previous build indefinitely - the shell only refetches when the
   cache name changes. v16: rapidCard href hardening + the summariser.
   v17: itemGeo / "Where it's cheapest".
   v18: animated weather sky, radar collection stamp, themed election
   seat search + state filter.
   v19: on-demand Chart.js/Leaflet, series.json split, "Malaysia at a Glance"
   rename, per-condition weather icons. The cache name keeps the mygov- prefix
   deliberately: it is an internal key, and renaming it only orphans caches.
   v20: brief icon, holiday/school chip dropdowns.
   v21: live traffic feed (traffic.json in the data-bundle exclusion).
   v22: traffic marquee items - separators, clickable t.co links, slower
   scroll.
   v23: security + a11y pass - safeUrl on radar source links, honest roles on
   the vehicle/flood/route chips, keyboard activation for metro stations, and
   a real pause control on the traffic ticker.
   v24: Trend Radar claim/fact_details modal, claim previews, status filters,
   relative freshness, and filter/empty-state handling.
   v25: Merdeka flag splash, seasonal motif layer, redrawn glyph set, paired
   section cards, transport block row spanning, trend radar arrows kept in
   viewport, methodology endpoint URLs, per-section share buttons with live
   figures, and the travel share button joining its row.
   v26: daily ridership by service on Public Transport - a ridership_headline
   card (trips taken, not unique passengers) with week-on-week moves and a
   share bar, plus the section methodology noting the new source.
   v27: the ridership card drops Rapid Bus Kuantan (its series is not being
   updated), and the FX hero shows the newest of BNM's four daily references
   (09:00/11:30/12:00/17:00) instead of always the 12:00 rate, with the
   collector now running just after each reference.
   v28: fuel card + methodology name the Thursday weekly-update cadence.
   v29: Live Vehicles open on the Rapid KL feed by default, with network
   chips for KTMB trains / Rapid Penang / All, and the Penang route-name
   load deferred until that feed is actually shown.
   v30: Public Transport drops the static per-route scheduled-trip tables
   (and the route search that only filtered them) - actual daily ridership
   now lives in the ridership card.
   v31: each transport network's route/stops/trips KPIs live in their own
   titled card instead of a bare KPI row.
   v32: Rapid Penang joins the transport network cards (GTFS-static, plain
   row-per-trip counts) with its own filter chip and stops coverage.
   v33: the ridership card is renamed "Daily ridership by service" to match
   data.gov.my's own dashboards - it was mislabelled as trips.
   v34: the All stops card asks for location once when Public Transport
   opens and shows nearest stops by default, no tap required.
   v35: nearest stops are capped at 50 km so a KL visitor no longer sees
   Rapid Penang's "nearest" stops from 300 km away.
   v36: FIDS stops serving truncated boards - the collector retries failed
   pages, the Worker falls back to a live full-day fetch instead of a short
   board, and a partial board is labelled rather than looking empty.
   v37: nearest stops reuse the app's single detected location (weather's
   GPS/IP fix) instead of asking the browser for a second fix.
   v38: FIDS status labels are direction-aware - arrivals no longer show
   "check-in open" (COP on the A board is the arrival process open), and
   the missing departure gate/check-in codes are labelled.
   v39: earthquakes now expire after 3 hours (still within 500 km of
   Malaysia) instead of 24, so a replayed or old quake never lingers.
   v40: Chrome AI upgrades - in-memory summary caching, structured payload extraction, Ask MyGov natural language assistant, Morning Citizen Brief, and ELI5 plain language metric explainers.
   v41: fix Ask MyGov container mount placement and add instant client-side open data matcher fallback for universal browser accessibility.
   v42: wire up ? metric explainers universally across all sections with fallback plain-language breakdowns.
   v43: implement aiSpeak speech synthesis engine with voice selection and speech cancel/toggle.
   v44: fix action button contrast and harden voice synthesis fallback and browser queue resume.
   v45: enforce high-specificity dark theme contrast on action links and ensure synchronous speech synthesis invocation.
   v46: intelligent multi-domain search fallback indexer and enhanced button icon styling.
   v47: restore complete AI runtime helpers and prevent fallback exception loop.
   v48: fully bind action and voice buttons to site design system .btn / .btn-a theme tokens.
   v49: intelligent metric-extracting open data question answering engine for precise factual responses.
   v50: state-level sub-national demographic resolution for population queries.
   v51: UI/UX overhaul Phases 1-3, location bookmarks, section pinning & reordering, bus route pagination tray, table CSV copy, persistent accordions, and variable reference fixes.
   v52: Universal top-level active warnings alert banner elevated above traffic ticker and live vehicle feeds.
   v53: Automatically load and rank nearest public transport stops across all networks by default.
   v54: Segregate school holidays (KPM calendar) and state-specific vs nationwide public holidays in Ask MyGov AI assistant.
   v55: Location search query refinement and state demographic enhancements.
   v56: Redesign website icons to modern design standards with SVG favicon and high-DPI PWA assets.
   v57: Warm the live vehicle feeds on idle so the card is populated before the user scrolls to Transport.
   v58: Breaking news ranked by a news-desk editor pass with impact tier and what/who/impact bullets on the card.
   v59: Breaking feed capped at 10 editor-picked stories with urgency tier, editor summary and assigned category.
   v60: Drop the source count from trend cards; show every outlet in the detail sheet even when its URL is unresolved.
   v61: Remove Ask MyGov and My Day Brief. The assistant answered from a
   hand-written regex table with figures baked into the source, so on the
   ~99% of devices without Gemini Nano it stated stale numbers as official
   ones; the brief re-summarised the Daily Brief band it was attached to.
   v62: Implement Sovereign Ruby & Gold Bunga Raya (National Flower) brand icon redesign suite.
   v63: Ensure 100% transparent background across all vector SVGs and PNG assets with drop-shadow brand mark styling for light/dark theme adaptability.
   v64: Add multi-resolution transparent favicon.ico (16x16, 32x32, 48x48) and favicon-32/16 PNG fallbacks.
   v65: Ensure 100% solid opacity across flower interior (petals, navy core, gold veins) with outer transparent background for light and dark themes.
   v66: Header brand mark scaled up against the title lockup (42px desktop,
   38px under 620px, matching intrinsic img attrs), and the active-warnings
   band drops its duplicate warning emoji - the .warn-top-tag badge already
   carries the icon.
   v67: TomTom traffic incidents collector - traffic_incidents.json added to
   the data-bundle exclusion list (structured urban/destination incidents,
   complementing the highway-only InfoTrafikGZ feed).
   v68: Traffic incidents panel - region chips, KPI chips and incident list
   under the marquee, auto-selected from the location pipeline (geo.osm state),
   with a saved region choice in localStorage.
   v69: Traffic incidents panel freshness - feed older than 6h hides the panel
   entirely, and ended incidents (past endTime) are dropped from the list and
   KPI counts, so yesterday's jams never show as today's.
   v70: TomTom incidents merged INTO the marquee instead of a separate panel -
   no new section. Region-scoped (visitor's state), active-only, fresh-only;
   collector now also carries per-incident events descriptions ("Queuing
   traffic") and magnitudeOfDelay.
   v71: Drop the top-of-page active-warnings band (v52). The sticky nav already
   carries a Warnings entry with a live count badge and status dot, and the
   hazard strip's first tile opens on "N active alerts" - the band was a third
   copy of the same number, and unlike the nav it scrolled away. It existed
   because Live Vehicles was rendering above Warnings: a stray </section> in
   index.html left #live-sub outside #transport, and applySectionOrdering()
   re-appends every section to #main, so the orphan floated to the top. The
   sub-block is back inside Transport, which is the actual fix.
   Also v71, TomTom: the collector's iconCategory map was hand-written and
   shifted, so 875 of 1,084 incidents - ordinary jams - were published as
   "Accident" and every road closure as "Road works". Replaced with TomTom's
   published v5 taxonomy, with a CI assert so a name outside it fails the run.
   The feed no longer ships polylines it never drew (905 KB -> 72 KB),
   collapses one jam reported on N adjacent segments (and in both directions)
   into one, and ranks numbered roads above housing-estate lanes. The ticker
   picks the visitor's region from their coordinates against the region
   bboxes instead of a state lookup that put Terengganu in Kuantan and every
   uncovered state in the Klang Valley, and it re-picks whenever the location
   pipeline moves - it used to run once at boot, before geo resolved, so
   nearly everyone got the Klang Valley. Both feeds now render through one
   painter, so whichever lands second no longer wipes the other.
   Also v71, earthquakes: the alert was mechanically fine - feed fetches,
   n_distancemas parses, filters apply - but its 12-hour window was set against
   a phenomenon that happens ~1.5 times a month within 500 km, so a card was on
   screen roughly 0.3% of the year and nobody could tell working from broken.
   The deck now carries seven days; only the last 24 hours count towards the
   nav badge, which still means "right now". Four files documented four
   different windows (3h, 12h, 24h, "strictly the last 24h"); they now all
   state the one that is implemented.

   Also v71, location: picking a place by hand kept the previous fix's OSM
   state and wrote it back to localStorage, so choosing Kuching while the last
   fix was in Selangor left the visitor's state as Selangor - which is what the
   holiday chips read. A pick now clears the stale position and resolves the
   chosen place's own coordinates and state. The hero's dead "selected area"
   text became a real "use my location" button (previously there was no way
   back to auto-detect once you had picked), the weather card's "change" button
   is named for what it does rather than sharing a label with a different
   action, and the observation time stopped overwriting that whole control.
   Also v71, USGS: MET's earthquake feed is no longer live. Checked 15 Aug 2026
   with the cache bypassed (cf-cache-status: BYPASS, so this is the origin's
   own answer): 836 events whose newest was six days old, and no sign of that
   morning's M6.9 at Pematangsiantar - 268 km from the Perak coast, well inside
   the radius this page filters on. Over the preceding 30 days MET listed 2
   events within 500 km; USGS listed 8. USGS now runs as the live source
   through a new /api/quakes Worker proxy (earthquake.usgs.gov is deliberately
   not in the connect-src allowlist, and the proxy also edge-caches one fetch
   of a 1.6 MB worldwide feed for every visitor); MET is merged in for what it
   does carry, and duplicates are collapsed on a two-minute/150 km tolerance.
   Cards name their source.

   Also v71, Trending folds. It was 430px of carousel between the nav and the
   first data section; folded to its heading and freshness stamp it gives back
   ~290px, and the choice is remembered.
   v72: Two layout fixes.
   The trend/breaking detail sheet's title was the only head child that could
   shrink and the only one without flex-grow, while each pill reserved 44px to
   clear the ✕ button. On a 375px screen that left the headline 154px and eight
   lines tall - a narrow column beside a mostly empty header. The ✕ clearance
   is now the head's own padding, the title has a 220px floor, and the pills
   wrap beneath it.
   The touch-target rule for disclosure summaries used `padding:9px 0`, which
   also zeroed the horizontal padding of the summaries that had some - and the
   table disclosures ("All locations table", places, election, ridership) use a
   full .card-h as their summary. On touch their heading sat flush against the
   card border while the table below stayed inset. Now vertical-only.
   v73: The postcode field was the only flexible item in its row, so the
   "2,932 postcodes · type to filter" counter took its width straight out of
   the input - 391px down to 179px the moment it appeared. The counter drops
   the "type to filter" half (the placeholder already says it), the field gets
   a 180px floor, and the counter ellipsises before the field gives. Also
   "1 matches" -> "1 match".
   v74: The traffic ticker never actually showed its TomTom half.
   The marquee animates each of two duplicated .traffic-run spans by -50% of
   its OWN width, on the belief that "the run is 2x content by construction" -
   but the painter puts the whole list in each of the two runs, not twice
   inside one. So each run slid half its width and snapped back, and only the
   first half of the list ever crossed the window. The highway posts were ~79%
   of a 12,587px strip, so they looped forever and the TomTom incidents in the
   tail were unreachable no matter how long you watched. Now -100%, which is
   one full run: when the first has left, the second is exactly where it began.
   The two sources are also interleaved rather than concatenated, so one of
   each is on screen within seconds instead of 87.
   Nothing older than two hours rides the strip now, from either source (was
   3h for the highway posts and 6h for the TomTom feed), and the collector
   moved to hourly 06:00-23:00 MYT so that rule does not just hide the layer.
   Jams also outrank roadworks: ranking roadworks higher read as "severity" and
   was wrong for a live feed - a roadworks layout is the same for weeks, a jam
   is what is happening now. Measured 15 Aug, 22:45: Klang Valley shipped 19
   active roadworks and 21 already-ended jams; Penang shipped 30 of 40 as
   roadworks. The collector now holds two thirds of each region's slots back
   from roadworks, which never expire and would otherwise crowd out the rest.
   Note: this bump is now enforced by .github/workflows/ci.yml, which fails
   the build if app.js or styles.css changed and VERSION did not.
   v75: Two hazard-deck fixes, one of which is this bump.
   The quake-age fix (3ba946b: a quake past 24 h drops its alert tint and
   leads with its age) shipped to the origin without a VERSION bump. CI caught
   it and failed, but Pages deploys off the branch regardless of CI, so the
   fixed app.js sat at the origin while every returning visitor kept being
   served the pre-fix copy out of the v74 shell cache - cache-first, no expiry,
   no remote lever. Two days on, the 15 Aug M6.9 was still wearing a red
   stripe with no age on it for anyone who had visited before: the fix was
   live and invisible at the same time. This bump is what actually delivers
   it. A red CI run on main means the shell needs a bump, not a re-deploy.
   Also v75: MET re-issues a standing bulletin per validity window instead of
   amending one row, so the strong winds and rough seas warning arrived three
   times on 17 Aug with identical text and drew three identical storm cards.
   Identical heading, body and instruction now collapse to one card carrying
   the widest window in force.
   v76: A quake past the alert window leaves the deck entirely.
   v75 muted its stripe, which was not enough: a two-day-old event still sat
   in a carousel headed "everything currently on issue", between a live storm
   warning and a river above its danger mark, and read as one more thing
   going wrong. The deck now carries only quakes inside EQ_ALERT_MS; older
   ones move to a collapsed "Recent earthquakes" list directly below it,
   beside the all-clear notices. Nothing is dropped - at ~1.5 events a month
   within 500 km, expiring them at 24 h would leave the earthquake feature
   empty on ~99.7% of days, which is what the week-long window exists to
   avoid. The empty-deck line changes with it: it can no longer say there
   have been no quakes in seven days while listing some underneath.
   v77: The earthquake window is 24 hours, and there is only one of them.
   v76 kept older quakes on the page in a collapsed list. They should not be
   on the page at all: if nothing has happened, that is the answer, and the
   section already works that way for warnings and river gauges. The week was
   justified on a scarcity measured against MET's feed while it was stale -
   the fault USGS was added to fix. Re-measured against USGS over the year to
   17 Aug 2026, same 500 km filter: 88 events on 76 separate days, so a
   24-hour window has something to show about one day in five. EQ_ALERT_MS is
   gone with the split - badge and deck count the same events now, and the
   collapsed "Recent earthquakes" block v76 added is removed.

   v78: /series.json and /hotel.json join the never-intercepted data bundles.
   They were absent, so the SW served them cache-first and a returning
   visitor's exchange-rate card stayed on the copy their first visit cached -
   the 2026-08-10 slow.json regression again, on the bundle finance moved to.
   The bump also evicts the stale copies already sitting in v77's shell.
   v79: the live FX fallback path (used when KV is cold, e.g. a deploy window)
   now keeps all 9 currencies (cny/jpy/thb/aud were truncated to 6 columns,
   blanking those lines in the chart until the next KV push). */
/* v80: Phase-0 CLS/a11y pass - hero slots ship pre-rendered skeletons (wx
   prose, brief, holiday row, two-card travel skeleton), Trend Radar ships
   folded with the state mirrored server-side via the mygov_rf cookie, radar
   init moves off the critical boot path, marquee clone is inert.
   v83: Phase-2 interactivity - sortable tables, CSV copy, chart crosshair
   (see the v83 note below).
   v84: Phase-3 - .wx-t-min min-temp color uses --fg-2 (the old #93a0b6
   failed 2.26:1 on the light theme's tinted today-card; --fg-2 passes
   5.91:1 dark / 6.62:1 light on that same background).
   v88: Live buses. The Rapid KL and Penang feeds were proxying the operator's
   kiosk (/api/rapid), whose Azure app is decommissioned - it answers "Web App -
   Unavailable" and the kiosk page redirect-loops, so every visitor got "feed
   unavailable" over an empty map. The feed now leads with the official
   api.data.gov.my GTFS-RT vehicle positions (73 Klang Valley buses and 141
   Penang when measured on 16 Nov 2026) and only asks the kiosk when that feed
   comes back empty, so a returning visitor's cached shell stops replaying the
   dead-feed shape.
   v89: Finance reads Bank Negara's own OpenAPI through a new /api/bnm route.
   The real OPR line replaced a note that claimed the policy rate was not
   published anywhere, and Kijang Emas coin prices joined the headline grid -
   so the cached shell must not keep serving the old card.
   v90: Full-stack audit fixes - manual Refresh no longer crashes on missing
   LOADERS.flood, Prompt API aiParamsRead/aiParams declared, Leaflet theme
   toggle and dark-tile inversion fixed, FX tooltip/IDR delta/null handling,
   flood chip timestamps, hotel KPI modes, election vote-share bar, horizontal
   bar chart crosshair, header .badge rule, async race guards, AQI fallback
   cleanup, and /election.json + /aqi.json added to the never-intercept list
   (retiring unused /transport_history.json).
   v91: RakyatLens import (Stage 2) - donation link and the original owner's
   domain-bound origin-trial token removed from index.html, holiday source label
   neutralised in app.js, URLs moved to a placeholder host. Cache prefix is
   still "mygov-" until Stage 6 renames it.
   v92: RakyatLens app shell (Stage 3A). "/" is now the new app (public/index.html
   plus public/rl/*) and the original dashboard moved to /explorer
   (public/explorer.html). The precache holds the new shell only; the explorer's
   own files (app.js, styles.css, vendor scripts) are cached the first time the
   explorer is opened, by the cache-first branch below. Navigations are cached
   per page instead of all under "/index.html". CI bumps this VERSION when any
   file in public/rl/ (except the style guide), index.html or explorer.html
   changes; tests/rl_shell.test.mjs checks the list below covers every module.
   v93: Discover screen (Stage 3B): population, economy, jobs, states, districts, tourism and new vehicles, with
   on-demand charts. Chart.js is cached cache-first the first time a chart is opened.
   v94: Living screen (Stage 3B): fuel prices and cost calculator, inflation, household income, pay-versus-prices,
   grocery prices. New modules calc.js, derive-living.js, share.js, views/living.js, living.css and the two
   living.* dictionaries are precached.
   v95: Ask RakyatLens (Stage 5): rule-based question reader and answers (ask.js, ask-answer.js, ask-view.js), shared
   share button (share-ui.js), My Area card order (area-priority.js), the ask.* dictionaries.
   v96 (Stage 6): cache names renamed to rakyatlens-*; no automatic skipWaiting (the page offers the update);
   the app shell is served cache-first from the versioned cache (no network round trip on slow phones); install fails and
   retries rather than activating half a precache; location lookups are not stored; /explorer is network-first with a
   4 s limit before the saved copy is used. New module pwa.js.
   v97: grocery prices accept the collector's real shape (the basket index is null for the month still being collected).
   v98 (Stage 7): the Explorer page says "RakyatLens Explorer" instead of the original product name; canonical and
   Open Graph URLs point at the workers.dev address.
   v99: pop-up sheet (sheet.js, styles in components.css); Discover is a grid of hero cards that open their content in that
   pop-up; app.js skips rebuilding a screen when only the address was edited in place.
   v100: Home Today parts (Heads-up strip, groceries card, rain strip, card order); live hazard feeds (cache "no-store") are never intercepted or stored.
   v101: Living hero cards (petrol cost calculator, pay vs prices, grocery prices) open in the shared pop-up; sheet.js keeps the
   scrollbar gutter only when the page had one, and accepts a function for returnFocusTo.
   v102: laptop layout (wider page, Home and Living in two columns at 64rem and up); Living and Discover build each card on
   its own; Home groceries card redone (aligned tables); red and yellow weather alerts on Home; EN and BM strings.
   v103: laptop and phone layout: cards fill each row with no gaps (packRows in ui.js; stretch rows; a lone last card takes
   the full row), a slimmer header; the Heads-up strip is a tinted red or yellow card with an "Official" label on the
   government readings; each grocery row has a simple picture (the item's photo from grocery-photos/ when it has one, else grocery-icons.js, drawn here).
   v104: the Living grocery item panel shows the item's picture beside its price.
   v105: Home petrol sparkline for the recent weeks, a "Since your last visit" card, and a live clock.
   v106: Home fixes: clock and sparkline imports, the recap CSS restored, grocery tables scroll inside their block on a 320 px phone.
   v107: slimmer phone header and tab bar (header 63 -> 47 px, tab bar 72 -> 56 px, tighter EN | BM switch; laptop unchanged).
   v108: the state is found automatically: a pop-up asks once per visit for the device location and keeps only the state name (locate.js, locate-prompt.js).
   v109: the petrol card lives on Home again; Living no longer shows it, and #/living?topic=fuel opens Home.
   v110: Living cards keep their height while loading (inflation, household income, grocery hero), so the screen does not jump.
   v111: splash screen on cold start (boot.js): shown at once while the app loads, then handed over; its stylesheet is precached.
   v111: Calculations and Grocery screens replace Discover and the Living calculators; the tab bar has five tabs (Home, Living, Grocery, Calculations, Settings).
   v112: grocery item photos beside each item (grocery-photos/, with the drawn icon as fallback); grocery-photos.js is precached.
   v113: heads-up card: summary first, locations by state, no repeats, glow for active issues (#51).
   v114: laptop navigation: a floating Menu button (bottom right) opens the tab bar's links; the header slides away while reading (nav.js); a slimmer laptop header. Phones unchanged.
   v115: Home petrol card: "What does this mean?" with the two weeks before and a year ago compared with this week; a Historical price line chart that shows the value and change on hover or touch; dividers between Home cards on a phone.
   v116: laptop brand and EN | BM switch 44 px tall; the floating Menu button is a larger solid blue button.
   v117: Living shows My area (when a state is saved) and the Jobs and unemployment card.
   v118: Stage 2 cleanup: the unused Living placeholder (soon.js) is gone; grocery basket labelled Latest; Calculations footer no longer says Discover.
   v119: rebased Stage 2 onto staging v118 (PR #62 also used v118): the merged shell changes need their own version.
   v120: one card language: "See details" dropdown on Home, Living, Grocery and Calculations, with a divider; big figures count up once (countup.js); stacked cards rise in one after another; grocery table names wrap by word.
   v121: Living is the everyday toolkit: the two calculators as pop-up cards, plus links to petrol prices (Home) and grocery prices.
   v121: Discover is a tab again: six categories (economy and jobs, population and society, transport and vehicles, tourism, environment, state comparisons) on views/discover.js, with an air quality card from /api/aqi. #/discover links open it.
   v122: Discover card fixes (one percent sign, smaller figures) and six tabs fit a phone (smaller labels).
   v123: Living toolkit (PR #65) merged with Discover on staging: the version moves past both.
   v121: Stage 8 layout: the laptop Menu button stays solid blue (the glass rule had made its text unreadable); links in source lines are 44 px tap targets.
   v124: Stage 8 layout merged on top of the Living toolkit and Discover: the version moves past all of them.
   v121: alerts: a short setup guide after the splash (location, then notifications; on iPhone it first asks to add the app to the Home Screen), push notifications for urgent Heads-up changes (thunderstorm, flood, official warnings), and an Alerts card in Settings.
   v125: alerts (PR #69) merged on top of the Stage 8 layout, the Living toolkit and Discover: the version moves past all of them.
   v126: Home petrol card shows what a change means for a 50-litre fill again (owner decision, 14 Dec 2026).
   v127: Living: remove the stray "jobs" card entry from the merge of main into staging (it called a jobsCard that is not in this file). Living is back to the staging layout before that merge.
   v128: Tourism and the Living screen are removed. Inflation and household income moved to Discover (Economy). Tourism data, its collector, workflow and Worker route are gone. The Living route now opens the matching screen (Calculations, Grocery, Discover or Home).
   v133: News is easier to find and read: banded category headings with a story count, and a "Latest news headlines" row in Quick tools on Home and under the Discover intro.
   v130: Latest News tab (News): breaking headlines from Malaysian outlets grouped by topic, a pop-up with a short summary and the link to the full story, and Sebenarnya.my fact checks. Served from /news.json (collect_latest.py, no AI).
   v129: Grocery is a dashboard (PREVIEW, not yet approved): headline figures, the basket index over time (chart, nationwide or by state), biggest rises and falls with a picture of each item, a searchable and sortable item table, and an item pop-up with its price history and its price by area, grouped by state.
   v132: Home: the "Since your last visit" card is removed (it did not show anything about the reader). Its rules, storage and tests are gone; the petrol chart, live clock and the rest of Home are unchanged.
   v133: News visibility (PR #88), as merged in staging.
   v134: Heads-up: river gauges at Danger are grouped by state (bold heading, district bullets), with thin dividers between rows.
   v135: share preview: index.html adds the Open Graph and Twitter title, description and image tags (WhatsApp, iMessage, Facebook); the banner image is compressed to 155 KB, same address.
   v136: new slogan "Made in Malaysia, Only for Malaysian" (BM: "Dibuat di Malaysia, Hanya untuk Rakyat Malaysia.", needs native review) on the splash, the title and the share banner.
   v135: Grocery item list is open: a scrolling table box with a sticky header on laptops, category bubbles above it, and the phone list runs down the page.
   v138: settings, alerts card and location styles, as merged in staging (PR 94).
   v139: Calculations guidance: a plainer intro, a how-to with a worked example on each calculator card, and the Home quick tool for petrol asks the daily-drive question and opens the trip calculator.
   v149: Grocery "All items" starts as a short preview on every screen (the table on a laptop, a few item rows on a phone), with the item count and an arrow below it that opens the whole list (a click, Enter or Space).
   v147: Home weather card opens a map pop-up: rain radar (RainViewer), JPS river gauges and MetMalaysia warnings on OpenStreetMap; CSP allows the RainViewer host.
   v146: Ask RakyatLens: "petrol last two weeks", "inflation over the last year" and "is petrol going up?" compare stored figures (ask-history.js); a misspelt question gets a "Did you mean" button and related pages; new strings in the ask.* dictionaries.
   v148: nearest district after the location pop-up (district-lookup.js), district centres from geo.json.
   v145: The Home weather card shows an animated picture that matches the weather (sun, clouds, rain, storm, mist; moon at night); still for reduced motion.
   v140: The setup guide opens with an About RakyatLens screen (what the app is for, three points, Get started or Skip the setup), then the steps as before. Every page has one short line under its heading saying what the page is for. Android browser tabs get an Add to Home Screen step first.  */
const VERSION    = "rakyatlens-v149";
const SHELL      = `${VERSION}-shell`;
const API_CACHE  = `${VERSION}-api`;
const KEEP       = new Set([SHELL, API_CACHE]);
const SHELL_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/rl/boot.js",
  "/rl/app.js",
  "/rl/countup.js",
  "/rl/reveal.js",
  "/rl/app.css",
  "/rl/tokens.css",
  "/rl/splash.css",
  "/rl/components.css",
  "/rl/icons.svg",
  "/rl/areas.js",
  "/rl/locate.js",
  "/rl/locate-prompt.js",
  "/rl/district-lookup.js",
  "/rl/locate.css",
  "/rl/alerts.js",
  "/rl/alerts-local.js",
  "/rl/push.js",
  "/rl/setup-guide.js",
  "/rl/i18n/alerts.en.js",
  "/rl/i18n/alerts.ms.js",
  "/rl/i18n/setup.en.js",
  "/rl/i18n/setup.ms.js",
  "/rl/i18n/locate.en.js",
  "/rl/i18n/locate.ms.js",
  "/rl/calc.js",
  "/rl/derive-living.js",
  "/rl/living.css",
  "/rl/share.js",
  "/rl/ask.js",
  "/rl/ask-answer.js",
  "/rl/ask-history.js",
  "/rl/ask-view.js",
  "/rl/share-ui.js",
  "/rl/sheet.js",
  "/rl/area-priority.js",
  "/rl/i18n/ask.en.js",
  "/rl/i18n/ask.ms.js",
  "/rl/data.js",
  "/rl/derive.js",
  "/rl/format.js",
  "/rl/i18n.js",
  "/rl/i18n/en.js",
  "/rl/i18n/ms.js",
  "/rl/i18n/living.en.js",
  "/rl/i18n/living.ms.js",
  "/rl/meta.js",
  "/rl/router.js",
  "/rl/store.js",
  "/rl/ui.js",
  "/rl/pwa.js",
  "/rl/nav.js",
  "/rl/discover.js",
  "/rl/news-data.js",
  "/rl/news.css",
  "/rl/i18n/news.en.js",
  "/rl/i18n/news.ms.js",
  "/rl/views/news.js",
  "/rl/discover-chart.js",
  "/rl/discover-data.js",
  "/rl/glance.js",
  "/rl/glance-data.js",
  "/rl/grocery-icons.js",
  "/rl/weather-map.js",
  "/rl/weather-map-data.js",
  "/rl/weather-map.css",
  "/rl/i18n/map.en.js",
  "/rl/i18n/map.ms.js",
  "/rl/grocery-photos.js",
  "/rl/i18n/glance.en.js",
  "/rl/i18n/glance.ms.js",
  "/rl/views/home-glance.js",
  "/rl/i18n/recap.en.js",
  "/rl/i18n/recap.ms.js",
  "/rl/discover.css",
  "/rl/i18n/discover.en.js",
  "/rl/i18n/discover.ms.js",
  "/rl/i18n/pages.en.js",
  "/rl/i18n/pages.ms.js",
  "/rl/views/kit.js",
  "/rl/views/calc-cards.js",
  "/rl/views/calc-facts.js",
  "/rl/views/calculations.js",
  "/rl/views/discover.js",
  "/rl/views/grocery.js",
  "/rl/version.js",
  "/rl/weather.js",
  "/rl/weather-scene.js",
  "/rl/views/home.js",
  "/rl/views/settings.js",
  "/rl/views/alerts-card.js",
  "/brand/logo-horizontal.svg",
  "/brand/logo-horizontal-dark.svg",
  "/brand/favicon.svg",
  "/brand/favicon-32.png",
  "/brand/apple-touch-icon.png",
  "/brand/icon-192.png",
  "/brand/icon-512.png",
];

/* Icons are nice to have in the cache; everything else in SHELL_ASSETS must be fetched or the install fails
 * (and is retried on the next update check) so a version is never half precached. */
const OPTIONAL = /^\/brand\//;
const NAV_TIMEOUT_MS = 4000;

self.addEventListener("install", event => {
  // No skipWaiting here: the page offers the update and asks for it with the "skip-waiting" message below.
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await Promise.all(SHELL_ASSETS.map(async url => {
      try {
        const res = await fetch(new Request(url, { cache: "reload" }));
        if (!res.ok) throw new Error(url + " " + res.status);
        await cache.put(url, res);
      } catch (e) {
        if (!OPTIONAL.test(url)) throw e;
      }
    }));
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => !KEEP.has(n)).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* Data requests (explorer): network first, last-good copy as the offline fallback. */
const isApi = url =>
  url.hostname === "api.data.gov.my" ||
  url.pathname.startsWith("/api/");

/* Requests that carry a person's location or place name: never stored. */
const isPrivate = url =>
  url.pathname === "/api/reverse" || url.pathname === "/api/geocode" || url.pathname === "/api/geoip";

const quietPut = (cache, key, res) => cache.put(key, res).catch(() => { /* quota: not fatal */ });

const withTimeout = (promise, ms) => new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("timeout")), ms);
  promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try { url = new URL(request.url); } catch { return; }
  if (!/^https?:$/.test(url.protocol)) return;

  if (isPrivate(url)) return;   // straight to the network, nothing kept

  /* Live hazard feeds (weather warnings, river gauges, air quality) from the new app are asked for with cache "no-store"
   * and are never intercepted or stored here: an old warning or an old "all clear" must never come back from a cache.
   * (The explorer's own requests for the same paths do not carry it and keep their labelled offline copy.) */
  if (request.cache === "no-store" && isApi(url)) return;

  // Navigations.
  //   The app ("/" or "/index.html"): cache-first from this version's precache, so it opens at once and offline. Hash
  //   routes (#/living) are the same document. It only changes when a new service worker takes over.
  //   The explorer ("/explorer"): network first (with a 4 s limit so a slow connection falls back to the saved copy),
  //   kept for offline use. A page never visited before falls back to the app shell, which shows its offline banner.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const key = url.pathname.replace(/\/+$/, "") || "/";
      if (key === "/" || key === "/index.html") {
        const hit = await caches.match("/", { cacheName: SHELL });
        if (hit) return hit;
        try { return await fetch(request); } catch { /* offline and never installed */ }
        return new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
      }
      try {
        const fresh = await withTimeout(fetch(request), NAV_TIMEOUT_MS);
        if (fresh.ok && key === "/explorer") {
          const cache = await caches.open(SHELL);
          await quietPut(cache, key, fresh.clone());
        }
        return fresh;
      } catch {
        return (await caches.match(key, { cacheName: SHELL })) ||
               (await caches.match("/", { cacheName: SHELL })) ||
               new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
      }
    })());
    return;
  }

  // API proxy + api.data.gov.my (explorer only): network, falling back to the last good copy.
  if (isApi(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(API_CACHE);
      try {
        const fresh = await fetch(request);
        // Only cache successes, and never buffer the large GTFS ZIPs (either
        // upstream or via our proxy) - an 8 MB archive per agency would blow
        // through the Cache Storage quota for data the page immediately
        // reduces to a small summary anyway.
        const isZip = url.pathname.startsWith("/gtfs-static") ||
                      url.pathname.startsWith("/api/gtfs");
        if (fresh.ok && !isZip) await quietPut(cache, request, fresh.clone());
        return fresh;
      } catch (err) {
        const hit = await cache.match(request);
        if (hit) {
          // Tag it so the page can show an "offline - showing cached" state.
          const headers = new Headers(hit.headers);
          headers.set("x-rl-cache", "offline");
          return new Response(await hit.blob(), { status: hit.status, headers });
        }
        // No cached copy: let the failure reach the page as a real network
        // error. Synthesising a 503 here would make the app report
        // "the API returned HTTP 503" when the truth is "you are offline".
        throw err;
      }
    })());
    return;
  }

  /* Cross-origin sub-resources (map tiles, Open-Meteo) are left to the browser.
   *
   * A worker that calls respondWith() re-issues the request as its own fetch(), and a fetch() from a worker is
   * policed by `connect-src`, not by the `img-src` that governs the <img> the page actually made. Tiles would be
   * blocked inside the worker. Nothing here wants to cache them anyway. */
  if (url.origin !== self.location.origin) return;

  /* Data bundles are NEVER intercepted. KV serves them with a 10-minute edge TTL, so they are already fresh, and a
   * worker-cached copy would go stale: this exact bug showed Friday's exchange rates on 2026-08-10 in the original
   * project. The offline fallback for figures is the app's own labelled saved copy (rl.saved.* in localStorage), see
   * public/rl/data.js. Anything the collectors publish belongs in this list; only the shell does not. */
  if (/^\/[a-z_]+\.json$/.test(url.pathname)) return;
  if (url.pathname === "/feed.xml") return;

  // Everything else (shell modules, icons, vendor scripts): this version's cache first, then the network.
  event.respondWith((async () => {
    const hit = await caches.match(request, { cacheName: SHELL });
    if (hit) return hit;
    try {
      const fresh = await fetch(request);
      // Unknown paths answer with the app's HTML page (single-page fallback): never keep that under a script's URL.
      if (fresh.ok && !/text\/html/.test(fresh.headers.get("content-type") || "")) {
        const cache = await caches.open(SHELL);
        await quietPut(cache, request, fresh.clone());
      }
      return fresh;
    } catch {
      return new Response("", { status: 503 });
    }
  })());
});

self.addEventListener("message", e => {
  if (e.data === "skip-waiting") self.skipWaiting();
});

/* Alerts (push). The Worker (src/alerts-cron.js) sends an encrypted JSON message { title, body, tag, lang, url } whenever a
 * thunderstorm, a flood or an official warning starts for the state the person chose. The title and body say what it is
 * about, in the language the person picked. Every push MUST show a notification: iPhone and Safari take push permission back
 * from a site that receives a message and shows nothing. So a message that cannot be read still shows a plain notification. */
self.addEventListener("push", event => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = {}; }
  const ms = d.lang === "ms" || (!d.lang && /^ms/i.test(self.navigator.language || ""));
  const title = typeof d.title === "string" && d.title ? d.title : (ms ? "Amaran RakyatLens" : "RakyatLens alert");
  const body = typeof d.body === "string" && d.body ? d.body : (ms ? "Ada amaran baharu. Buka kad Perhatian untuk butiran." : "There is a new alert. Open the Heads-up card for details.");
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: "/brand/icon-192.png", lang: ms ? "ms" : "en",
    tag: typeof d.tag === "string" && d.tag ? d.tag : undefined,
    data: { url: typeof d.url === "string" && d.url.startsWith("/") ? d.url : "/#/home?alert=1" },
  }));
});

/* A tap on the notification opens the app on the Heads-up card: an open window is focused and told where to go (the page
 * changes its own address), otherwise a new window opens there. */
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/#/home?alert=1";
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of list) {
      let same = false;
      try { same = new URL(c.url).origin === self.location.origin; } catch { /* skip */ }
      if (same && "focus" in c) { await c.focus(); c.postMessage({ type: "rl-open", url }); return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(url);
  })());
});
