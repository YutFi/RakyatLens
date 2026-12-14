# RakyatLens: Features

This file describes what the app does today, screen by screen, as on `staging` at the Stage 9 check (14 December 2026).
Each line is a feature a person can use. "Later" means decided but not built. Test coverage for each area is in
[QUALITY.md](QUALITY.md).

Status key: **Built** = in the app now. **Later** = decided, not scheduled. **Not offered** = the data does not support it.

## Shell

| Feature | Status | Notes |
|---|---|---|
| Five tabs: Home, Living, Grocery, Calculations, Settings | Built | A floating glass tab bar on a phone. On a laptop the same links sit behind one **Menu** button in the header, and the header slides away while reading. |
| Old links still open | Built | `#/discover` opens Living (its "Malaysia in numbers"). `#/living?topic=fuel` opens Home. `#/living?topic=groceries` and `#/living?calc=…` open Grocery and Calculations. Routing is in `rl/router.js`. |
| English / Bahasa Melayu switch | Built | Segmented `EN | BM` control in the header on every screen. Text is keyed, so a missing translation fails a check rather than showing English. |
| Light, dark or auto theme | Built | Auto follows the system until the person chooses. Saved in the browser. |
| Simple look (no glass) | Built | Turns off the frosted-glass effect. Also used automatically when the device asks for less transparency. |
| Honest states on every figure | Built | Each figure is marked live, latest, historical, estimate, official or user-entered. A missing or too-old figure shows "not available", never a number. |
| Live Malaysia time | Built | Home shows a clock in Malaysia time. It stops when you leave Home. |
| Offline | Built | The app shell is cached, so the screens open with no connection. Figures use the last saved copy, labelled with its date and time, and expire when too old. |
| Update prompt | Built | "A new version of RakyatLens is ready" with Update and Later. |
| Install as an app | Built | Chrome, Edge and Android get an Install button in Settings. iPhone and iPad get the Share, then Add to Home Screen steps. |
| Loading and failure states | Built | Cards load on their own, so one slow or failed source never blocks the others. A failed card shows a Try again button. |
| Splash screen | Built | Shown on a cold start, hidden after about 2.5 seconds. |
| Location | Built | You choose a state and district. A one-time prompt can find your state from your device location. The match to a state happens in the browser, and the position is not stored; nothing is required. |

## Home

Home lists what matters today for the saved area, most urgent first. Cards load independently.

| Feature | Status | Notes |
|---|---|---|
| Greeting and clock | Built | Greeting by time of day, Malaysia time, and the saved state (or a prompt to choose one). |
| **Ask RakyatLens** box | Built | Rule-based question reader and answer builder (`rl/ask.js`, `rl/ask-answer.js`). See Signature features. |
| **Heads-up** strip | Built | Official MetMalaysia weather warnings and JPS river levels for your state, and air quality. It stays at the top when there is an active issue, and gives an all-clear with the time it was checked when there is none. Not a flood forecast. |
| Petrol card (hero, full width) | Built | Market RON95 and BUDI95 prices, each dated. Shows the change since last week in words. "What does this mean?" explains the figures from fixed rules. "Historical price" is a 52-week line chart: hover or tap a point to see its date and exact price, and the highest and lowest price in words. Shows "BUDI95 not available" rather than a guess. |
| **Since your last visit** | Built | Appears only when this browser has an earlier visit to compare with: how RON95 has moved, the date it compares with, and a note that it is kept in this browser only. |
| **Your area** | Built | Appears when a state is saved. Population of the state and district where available, and a clear note where the district has no figures. |
| Weather today | Built | Today and a three-day rain outlook with a strip for each day. Rain advice comes first when rain is likely. Source: Open-Meteo, last good reading kept for six hours. |
| Groceries this month | Built | One grocery insight with its date and place. Links to the Grocery tab. |
| **In brief** | Built | The economy in a few lines, from the national data. |
| Quick links | Built | Links into Calculations for the petrol cost and pay calculators. |
| Card order | Built | The order follows a fixed score from today's data (rain, a big grocery move, a holiday this week) and your area. Dividers separate cards on a phone and on a laptop. |

## Living

Everyday economy. Each card has a source, period and coverage, and most have "Explain this".

| Feature | Status | Notes |
|---|---|---|
| **Your area** | Built | Shown first when a state is saved. |
| **Inflation** | Built | Headline CPI and your state as a rate over time. Core CPI is not shown. State CPI is an index, so states are not ranked by cost of living. |
| **Household income** | Built | National figures, with a district median where the data has one. |
| **Malaysia in numbers** | Built | A section with population (national, with a trend chart), compare up to four states (people, one-year change, share aged 65 and over, trend chart), districts of one state (biggest first, with one-year change), the economy (real GDP growth), jobs (unemployment, participation, people in work), tourism arrivals (shows "not available" until the tourism collector is switched on) and new vehicle registrations with the fully electric share. |
| Charts | Built | Every chart is interactive: hover (laptop) or tap and drag (phone) to read the exact value for a point. Charts load when opened. |
| Household expense estimate | Later | Only if a reliable benchmark dataset is found and checked. |
| District income, poverty and inequality | Later | The data has no survey year recorded, so it cannot yet be dated honestly. |
| Public transport (GTFS, KTMB ridership) | Later | Stays in the Explorer for now. |

## Grocery

Food prices from PriceCatcher (published monthly, middle shop prices). Four cards open as pop-ups.

| Feature | Status | Notes |
|---|---|---|
| **Basket index** | Built | A fixed basket of everyday items over time, with the change in RM 100 terms and the item count. |
| **Biggest rises and falls** | Built | The items that moved most in the last full month. Shows "not yet two complete months" when there is not enough data. |
| **Price of one item** | Built | Pick one item: its price now, how it moved, and its recent months. Each item has a picture. |
| **District price levels** | Built | Shows only districts with at least 100 items from 3 shops or more. Ranked as a basket price level, not a cheapest-shop claim. |
| Source and period | Built | Every card names PriceCatcher, the period and the coverage. Anything worked out from the prices is marked as an estimate. |

No "cheapest shop today" and no cost of living by state: the data does not support either.

## Calculations

Two calculators as hero cards. Each opens in a pop-up and its result is labelled as an estimate, because it is worked out from numbers the person typed and a published figure.

| Feature | Status | Notes |
|---|---|---|
| **Petrol cost** | Built | A fill-up (litres) or a trip (distance and fuel consumption per 100 km). The price is the market RON95 price, the BUDI95 price, or a price you type. Shows the price used and the total. The app never assumes you qualify for BUDI95. |
| **Pay against prices** | Built | The pay you type, compared with the published CPI over time. Shows whether pay has kept up. Always an estimate. |
| Share | Built | A calculator result can be shared as a link that reopens the same inputs, with no amounts in the link for pay. |

## Settings

| Feature | Status | Notes |
|---|---|---|
| Language and look | Built | Language, theme and simple look. |
| My area | Built | State and district, saved in this browser. "No district" and "not available" choices where the data has none. Federal territories have no district figures. |
| Install and offline status | Built | Install button or install steps, and whether the app is ready offline. |
| Data sources | Built | Each source with its publisher, licence, how often it updates and what it covers. |
| Method and privacy | Built | How figures are worked out, that the Ask box uses rules and no AI, and that preferences stay in the browser. |
| Clear data | Built | Removes saved preferences and saved copies from this browser, after a confirmation. |
| About | Built | Version, licence, credit to the original project, and a link to the **Explorer**. |

## Signature features

| Feature | Status | How it works |
|---|---|---|
| **Ask RakyatLens** | Built | Shown on Home, above the cards. Answers petrol prices, the cost of a fill-up for N litres (a labelled calculation), inflation and whether it is moving, which state is cheaper (it says plainly that there is no cost-of-living data by state and shows the supported figures), state comparison, today's summary, weather, population, jobs, GDP, household income, pay against prices, groceries, tourism and vehicles. English and Bahasa Melayu, forgiving of typos, and an honest "I can't answer that yet" with suggestions. Every figure carries its source and date, or the answer says it is unavailable. No AI, no external API. |
| **Explain this** | Built | Short parts per figure: what it means, why you may care, how it compares. Written from fixed rules tied to the dataset fields, in English and Bahasa Melayu. No generated text. |
| **My Area** | Built | State and district chosen by you, saved in this browser. With an area saved, the matching cards come first on Home, Living and Calculations, and the saved state feeds Ask answers. |
| **Share** | Built | One share button: the device share sheet, else copy the text and link, else show the text to copy by hand. The link opens the same screen and state. It never shares personal data. |
| **Explorer** | Built | The original full dashboard, kept intact at `/explorer` as an optional link from Settings. It was not restyled or audited for this redesign. |

## Not planned (original features left switched off)

News radar and trends, rapid-bus alerts, flight boards, highway traffic ticker, TomTom incidents, election results,
Gemini summaries, MCP and AI-agent endpoints, donation links. The collectors for these stay in the repository, switched off.
The tourism collector is also off, so the tourism card says "not available" until it is turned on.

## Known open question

- The Home petrol card no longer shows what a change means for a 50-litre fill ("filling 50 litres costs RM x less or more
  than it did that week"). That sentence came from `compareFuel` in `rl/derive-living.js`. The Home card was changed in
  PR #54, and `compareFuel` is now imported by Living but never called, so nothing displays it. Two browser checks in
  `glance.e2e.mjs` expect it. Whether this is a regression or an intended change is for the owner to decide; see
  [QUALITY.md](QUALITY.md).
