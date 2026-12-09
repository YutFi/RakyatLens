# RakyatLens: Data sources and limitations

Every figure in the app must be traceable to a row here. "Verified" means checked by a live request or by reading
the code during the audit (2026-12-09); "Not verified" means taken from the original project's documentation.
Licence wording and attribution text still have to be confirmed against each publisher's current terms before launch.

## Core sources (enabled)

| Dataset | Used for | Publisher and access | Updates | Coverage | Licence and terms | Key or login | Notes and limits |
|---|---|---|---|---|---|---|---|
| Fuel prices (`fuelprice`) | Petrol and diesel prices, history | data.gov.my open API | Weekly (per the original code) | National | Published as CC BY 4.0 per the developer portal; confirm attribution wording | None | **Verified** live 2026-12-09. Latest row 2026-12-03 carried `ron95` 3.42, `ron97` 3.65, `diesel` 4.42, `ron95_budi95` 1.99, `ron95_skps` 2.05, `diesel_budi` 2.10. Both market and BUDI95 prices are in the data; eligibility rules were not researched and must be read from the dataset notes before any wording. The original app's fuel card showed only the unsubsidised RON95 price |
| CPI (headline, core, by state), GDP, labour force, FDI, EPF, FX, population | Inflation, economy, employment, rates | OpenDOSM through data.gov.my | Monthly or quarterly depending on series | National; state CPI by state | CC BY 4.0 (confirm) | None | Collected into `slow` and `series` KV keys. **State CPI is an index over time, not a price level**: it cannot rank states by cost of living |
| Household income, poverty, gini (district), population by state, district, constituency | Living, Discover, My Area | OpenDOSM (storage.dosm.gov.my, data.gov.my) | Annual or less | District for most; national mean and median income | CC BY 4.0 (confirm) | None | Collected into `geo`. No household *expense* benchmark found in the repository |
| PriceCatcher (grocery prices) | Grocery price level by district, item trend | storage.data.gov.my Parquet files | Monthly files, collected daily | Premise level inside; published as district indices | CC BY 4.0 (confirm) | None | **Verified** the monthly Parquet file is reachable (HTTP 200); it is not on the JSON open API (404). See limits below |
| Weather forecast and warnings | Will it rain, official warnings | METMalaysia through data.gov.my | Several times daily | Locations (states, districts, towns) | CC BY 4.0 (confirm) | None | **Verified** the forecast endpoint responds (Malay text fields included). The original loads this directly from the browser, which uses 3 of the 4 allowed requests per minute per visit |
| Open-Meteo (live weather, hourly, air quality) | Live conditions, AQI | open-meteo.com | Live | By coordinates | Free for non-commercial use per their terms; **not verified**, check before launch | None | **Verified** that the forecast endpoint responds. Terms and rate limits not read |
| JPS flood gauges | Flood stations at warning or danger | publicinfobanjir.water.gov.my | About every 10 minutes (collector) | Gauge points, state counts | No formal API terms found in the repository | None | Not a district flood forecast. We claim only "stations near you" and official warnings naming the user's state |
| USGS earthquakes | Quake alerts | earthquake.usgs.gov | Live | Within 500 km of the user | Public domain, confirm | None | Optional |
| Public holidays and school terms | Calendar, planning | Original project uses a **third party's** free Worker (`mycal`) | Weekly | National and state | No agreement | None | **Risk**: can disappear. Replace with an official dataset or a vendored static list; data.gov.my may have one (not checked) |
| OpenStreetMap Nominatim | Search and reverse lookup of places | nominatim.openstreetmap.org via the Worker | Live | Worldwide | Usage policy: identifying User-Agent, rate limit, attribution | None | The Worker's User-Agent must name RakyatLens, not the original site |
| Prasarana GTFS (transport) | Discover, transport | data.gov.my | Static feed, cached 6 h | Klang Valley and others | CC BY 4.0 (confirm) | None | Large ZIP read in the browser |

## Optional collectors (core-adjacent, enable later if wanted)

BNM OPR and Kijang Emas (blocks Cloudflare Workers, so a collector writes to KV), health, JPJ vehicles, Tourism Malaysia visitor statistics (PDF), hotel statistics. They are not needed for the first release.

## Disabled sources (stay in the repository, off)

News radar and trends (RSS, Google Trends, Sebenarnya.my), rapid-bus alerts (scrapes via a reader proxy), airport flight boards (key taken from the airport site's JavaScript), highway traffic (scraped Telegram channel), TomTom incidents (API key), election results (about 810 requests), and everything that calls Gemini. Reasons: not needed for everyday questions, scraped or key-dependent, or an AI dependency. Together they would use most of the KV write allowance.

## Limits that shape what the app may say

1. **Groceries.** The published data gives, per item, a national monthly series; per district, a basket price index; per district, up to three premises ranked by relative basket price over a window (at least 15 basket items); and, per item, the five cheapest and five dearest districts. There are **no per-shop item prices** and **no per-shop observation dates**; the date is the dataset's. So "cheapest shop for chicken" cannot be answered. "Lowest basket price level among shops in <district>, as of <date>, based on N items" can. Never write "currently cheapest".
2. **Cost of living by state.** No dataset provides a cost level per state. We can show grocery price level (where available) and inflation, and state that housing, transport, services and others are not covered.
3. **Fuel.** Always show market and BUDI95 prices side by side; the user chooses which applies; never assume eligibility.
4. **Purchasing power and household budgets** are estimates built from CPI and income. They are labelled as estimates and show the inputs.
5. **Flood and weather warnings.** Only official warnings are shown as warnings. District-level claims only for datasets that carry districts.
6. **Freshness.** The JSON files in git are cold-start copies from August 2026. Live data exists only in Workers KV after collectors have run. The app labels or hides anything past its maximum age.
7. **Upstream limits** (not verified): data.gov.my 4 requests per minute per API family; Open-Meteo and Nominatim have fair-use limits.

## How old is too old (Stage 3A, `public/rl/meta.js`)

Days after the date a figure is about. Latest up to `fresh`; Historical (shown with its date) up to `stale`; hidden after that. The collector's own `generated` date must also be within `collector` days or the figure is shown as Historical.

| Figure | fresh | stale | collector |
|---|---|---|---|
| Petrol prices (weekly rows) | 10 | 45 | 4 |
| CPI headline, unemployment (monthly, published about two months behind) | 90 | 200 | 4 |
| Public holidays (judged on when the feed was collected) | 120 | 400 | 7 |
| District list (yearly) | 800 | 1500 | 400 |

Weather is live from Open-Meteo; a saved copy is used for up to 6 hours when the network fails. The holiday line needs the `HOLIDAY_API_BASE` variable (see the collector); without it the line is left out.

## What Discover shows, and how old is too old (Stage 3B, `public/rl/meta.js`)

| Card | File | Dataset | fresh | stale | collector | Notes |
|---|---|---|---|---|---|---|
| Population | `slow` | OpenDOSM `population_malaysia` (all residents, citizens and non-citizens) | 800 | 1500 | 4 | Yearly; the current year is an estimate |
| States and districts | `geo` | OpenDOSM population by state and by district | 800 | 1500 | 400 | Yearly. Federal territories have no districts in the data. 160 of 164 districts have a row for the newest year |
| Economy | `series` | OpenDOSM `gdp_qtr_real` (real GDP, RM million) | 240 | 450 | 4 | Quarterly, dated on the quarter's first day; stays Latest until the next release is due |
| Jobs | `series` | OpenDOSM `lfs_month` | 90 | 200 | 4 | Monthly; the rate, participation rate and people in work (thousands) |
| Tourism | `tourism` | Tourism Malaysia monthly arrivals (PDF collector) | 100 | 220 | 45 | **Collector is off in the core set**, so this card says "not available" until it is switched on. Licence wording unverified |
| New vehicles | `series` | data.gov.my `registrations_type_fuel` (JPJ), all vehicle types | 75 | 200 | 4 | Monthly; shows how many were fully electric |

Rules the screen follows: every figure shows source, period, coverage and last updated; Historical is labelled; a missing figure shows
the reason and no number; percent changes are found by date (the same month or quarter a year earlier), never by counting rows; the
"Explain this" text is a fixed set of written rules and only restates what the dataset holds. State comparison shows people, change and age
only: **no cost-of-living-by-state claim is made**, and state CPI is not used on this screen because it is an index, not a price level.
District household income, poverty and inequality are in `geo.json` but the survey year is not recorded there, so Discover leaves them out until the collector stores it.

## Attribution

Data from the publishers above is shown with a "Source" line on every figure and a Data sources page in Settings. Wording of the attribution (for example the CC BY 4.0 notice) is to be confirmed in Stage 3 against each publisher's page. Code credit to `mfaizalzain/mygov` (MIT) is in the repository's credits and licence files.

## Before adding any new source

Identify the real API or file, read its licence and terms, check update frequency, geographic coverage, historical depth, whether credentials are needed, and whether it works on a free plan. Add a row here in the same change.
