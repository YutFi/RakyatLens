# RakyatLens: Features

Status key: **Reuse** = already works in the original app and is kept; **New** = to be built; **Later** = decided, not scheduled.
Stage numbers refer to ROADMAP.md. Nothing in this file is built yet except the design system (Stage 2).

## Shell

| Feature | Status | Notes |
|---|---|---|
| Bottom tab bar: Home, Living, Discover, Settings | New, Stage 3 | Glass bar, four items, 48 px targets |
| English / Bahasa Melayu switch | New, Stage 3 | Segmented `EN | BM` button in the header. Keyed strings (not English-as-key) so a missing translation fails a check instead of silently showing English. Reuses the original's existing Malay text where possible |
| Light / Dark / Auto theme | New, Stage 3 | Follows the system unless the user chooses; saved locally |
| Simple look (no blur) | New, Stage 3 | Turns off glass effects; also automatic when the device asks for less transparency |
| Honest states on every figure | New, Stage 3 | live, latest, historical, estimate, official warning, unavailable |
| Offline shell and saved data | Reuse + change, Stage 6 | Shell cached today. Saved data shown with its age is new and needs the owner's approval (see ARCHITECTURE.md) |
| Update prompt | New, Stage 6 | "New version available, reload" instead of silently switching |

## Home

| Feature | Status |
|---|---|
| Greeting and selected area | New, Stage 3 |
| "Ask about Malaysia..." box (rule-based) | New, Stage 5 |
| One daily overview card, built from templates | New, Stages 3 and 5 (the original's narration used Gemini; replaced by templates) |
| Fuel summary (market price and BUDI95 price) | Reuse data, New UI, Stage 4 |
| One grocery insight, with date and place | Reuse data, New UI, Stage 4 |
| Weather today | Reuse data, New UI, Stage 4 |
| At most one active alert (official flood or weather warning) | Reuse data, New UI, Stages 3 to 4 |
| Quick links to calculators | New, Stage 4 |

## Living

| Feature | Status |
|---|---|
| Fuel prices and history (market and BUDI95, dated; history is market price only) | Done, Stage 3B |
| **Fuel cost calculator** (a fill-up or a trip; user picks the price that applies to them or types one) | Done, Stage 3B |
| Grocery comparison: district basket price level, per-item monthly trend, dated and with item count | Done, Stage 3B (districts with at least 100 items and 3 shops only) |
| Inflation and CPI (headline and the chosen state as a rate over time; core CPI is not shown) | Done, Stage 3B |
| Household income (national, district median where available) | Done, Stage 3B |
| **Purchasing-power calculator** (CPI plus pay the person types, and an official-only household check; always labelled estimate) | Done, Stage 3B |
| Household expense estimate | Later: only if a reliable benchmark dataset is found and checked |

## Discover

| Feature | Status |
|---|---|
| Population (national), with a trend chart | Built, Stage 3B |
| Compare states (the person picks up to 4): people, one-year change, share aged 65+, trend chart | Built, Stage 3B |
| Districts of one state, biggest first, with one-year change | Built, Stage 3B |
| The economy (real GDP growth), jobs (unemployment, participation, people in work) | Built, Stage 3B |
| Tourism arrivals | Built, Stage 3B; shows "not available" until the tourism collector is switched on |
| New vehicle registrations and the fully electric share | Built, Stage 3B |
| "Explain this" on every card (what it means, why you may care, how it compares): written rules, no AI | Built, Stage 3B |
| "See the chart" (Chart.js loaded on demand), share with copy-link fallback, deep links (`#/discover?topic=gdp`) | Built, Stage 3B |
| District income, poverty and inequality | Later: the data has no survey year recorded, so it cannot yet be dated honestly |
| Public transport (GTFS, KTMB ridership) | Later: stays in the Explorer for now |
| Cost of living by state | Not offered: no dataset gives prices by state |
| **Explorer**: the original full dashboard with its charts, kept intact as an optional link | Linked from Discover and Settings |

## Settings

Language, theme, simple look, state and district (no GPS needed), location preferences, data sources and methodology, privacy, about RakyatLens. Notification preferences appear only if notifications are ever built.

## Signature features

| Feature | Status | How it works |
|---|---|---|
| **Explain This** | New, Stage 5 | Three short parts per statistic: What does this mean? Why should I care? How does it compare? Written rules and calculations in EN and BM, each tied to dataset fields. No generated text |
| **Ask RakyatLens** | Done, Stage 5 | Rule-based question reader (`rl/ask.js`) and answer builder (`rl/ask-answer.js`), shown under the Home box. Answers petrol price, fill-up cost for N litres (a labelled calculation), inflation and whether it is moving, "which state is cheaper" (says plainly there is no cost-of-living data by state and shows the supported figures instead), state comparison, today's summary, weather, population, jobs, GDP, household income, pay against prices, groceries, tourism, vehicles. English and Bahasa Melayu, typo tolerant, honest "I can't answer that yet" with suggestions. Every figure comes from the data layer with source and date, or the answer says it is unavailable. No AI, no external API |
| **My Area** | Done, Stages 4 and 5 | State and district chosen by the user, saved in `localStorage`. With an area saved, the cards that use it come first on Home (a "Your area" card, then the weather), Living (state inflation, district income, district groceries) and Discover (compare states, districts); the saved state also feeds Ask answers. District figures appear only for districts the data has; federal territories have none |
| **Share** | Done, Stage 5 | One share button (`rl/share-ui.js`): native share sheet, else copy text and link, else the text is shown to copy by hand. On Ask answers, the petrol and inflation cards, the petrol calculator, the pay calculator and the Discover cards. The link opens the same screen and state (calculator inputs, compared states, a topic card, or the question itself). Never shares personal data; the pay calculator link carries no amounts |

## Not planned (original features left switched off)

News radar and trends, rapid-bus alerts, flight boards, highway traffic ticker, TomTom incidents, election results, Gemini summaries, MCP/AI-agent endpoints, donation links.
