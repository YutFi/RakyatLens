<div align="center">

<img src="docs/assets/banner.png" alt="RakyatLens: Made in Malaysia, Only for Malaysian. The Grocery screen in dark mode and the Home screen in light mode, from the live app, on two iPhone mockups." width="100%" />

<sub>Banner: screens captured from the live app on 22 December 2026, showing the real official data of that day.</sub>

<br />

# RakyatLens

**Made in Malaysia, Only for Malaysian.** (Bahasa Melayu, proposed: *Dibuat di Malaysia, Hanya untuk Rakyat Malaysia.*)

**Plain answers from Malaysia's public data**, for a phone or a laptop: Is petrol more expensive this week? Are grocery prices going up? Is pay keeping up with prices? Will it rain today? Is there a flood warning near me?

<br />

[![Open the live app](https://img.shields.io/badge/Open_the_live_app-rakyatlens.arifflutfi003.workers.dev-1f4fe0?style=for-the-badge)](https://rakyatlens.arifflutfi003.workers.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=for-the-badge)](LICENSE)
[![Free to run](https://img.shields.io/badge/Free_to_run-no_paid_APIs-16a34a?style=for-the-badge)](docs/ARCHITECTURE.md)
[![Languages](https://img.shields.io/badge/English_%7C_Bahasa_Melayu-1f4fe0?style=for-the-badge)](docs/PRODUCT.md)

![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-f38020?style=flat-square&logo=cloudflare&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088ff?style=flat-square&logo=githubactions&logoColor=white)
![Python](https://img.shields.io/badge/Python-3776ab?style=flat-square&logo=python&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-f7df1e?style=flat-square&logo=javascript&logoColor=black)
![PWA](https://img.shields.io/badge/PWA-5a0fc8?style=flat-square&logo=pwa&logoColor=white)
![Chart.js](https://img.shields.io/badge/Chart.js-ff6384?style=flat-square&logo=chartdotjs&logoColor=white)

[Features](#features) · [The screens](#the-screens) · [Alerts and setup](#alerts-and-the-setup-guide) · [How it works](#how-it-works) · [Get started](#get-started) · [Tech stack](#tech-stack) · [Docs](#docs) · [Credit](#credit)

<sub>Independent personal project. Not a government service, and not affiliated with, endorsed by or operated by any ministry or agency.</sub>

</div>

<br />

## Features

| | |
| --- | --- |
| 🧭 **Plain answers** | Every number shows its source, its date and what it covers, and is marked **live**, **latest**, **historical**, **estimate** or **official warning**. If the data is missing, the app says so instead of guessing. |
| ⛽ **Petrol first** | The Home card shows market RON95 and BUDI95 prices with a 52-week chart you can hover (laptop) or tap (phone) for the exact value. A calculator works out a fill-up or a trip. |
| 💬 **Ask RakyatLens** | Type a question such as "how much is petrol?" and get a short answer with its source. Answers are written rules, not AI, in English and Bahasa Melayu. |
| 🚨 **Heads-up strip** | The most urgent things first: official weather warnings, river levels at Danger and air quality for your state, grouped by state. |
| 📰 **Latest News** | Headlines from Malaysian outlets in the last 24 hours, grouped by topic. Each headline opens a pop-up with a short summary and the link to the full story. Fact checks from Sebenarnya.my sit at the bottom. |
| 🔔 **Alerts** | Optional notifications for flood, thunderstorm, rain and official warnings in your state. See [Alerts and the setup guide](#alerts-and-the-setup-guide). |
| 🛒 **Grocery prices** | Everyday food prices from PriceCatcher: the basket index over time, the biggest rises and falls, a searchable item table with each item's history and its price by area. |
| 📊 **Discover** | Malaysia's numbers in five categories, each card with a short insight, its source line and a chart where it helps. |
| 🔒 **Private by design** | No account and no sign-in. Your state, district, language and theme are stored in your browser only. |
| 🆓 **Free to run** | Cloudflare Workers and KV on the free plan, GitHub Actions for the data collectors, and public data from the Government of Malaysia. No paid APIs and no paid AI. |
| 📱 **Installable** | Add it to your Home Screen (iPhone, Android) or install it from the browser on a laptop. It opens fast and works offline for the app itself. |

## The screens

The bottom tab bar on a phone becomes one **Menu** button on a laptop. The screens are:

| Screen | What you get |
|---|---|
| **Home** | *Today at a glance*, most urgent first: the Heads-up strip, the **petrol** card with both prices and its chart, **your area** once a state is saved, the weather and rain outlook, a grocery insight, **In brief** (the economy in a few lines) and quick links. The **Ask** box sits above the cards. |
| **Discover** | Malaysia's numbers in five categories: **Economy** (real GDP growth, inflation, household income), **Jobs**, **Population and society**, **Transport and vehicles** (new registrations, including electric), **Environment** (air quality) and **State comparisons**. Each card has "See details" with the plain explanation, the licence and a Share button. |
| **News** | Latest headlines grouped by topic, with a pop-up for each story and fact checks from Sebenarnya.my. |
| **Grocery** | A dashboard of PriceCatcher food prices: three headline figures, the basket index (nationwide or by state), biggest rises and falls with a picture of each item, a searchable item table, and the district comparison. |
| **Calculations** | Two calculators, opened as pop-up cards: **petrol cost** (a fill-up or a trip at the market price, the BUDI95 price, or a price you type) and **pay against prices** (your pay against the published CPI). Results are labelled as estimates. |
| **Settings** | Language (English or Bahasa Melayu), theme (light, dark or automatic), your state and district where the data has them, alerts, the data sources and methodology, and privacy. |

## Alerts and the setup guide

A short guide runs once, right after the splash screen:

1. **Location.** Allow the device location once to find your state, or pick the state yourself.
2. **Install** (iPhone and iPad, in Safari only). Alerts need the app on the Home Screen, so the guide shows the three taps.
3. **Alerts.** Allow notifications if you want them. The guide only asks from a tap, as iOS and Android require.

You are sent a notification when the Heads-up card turns urgent for your state:

| Alert | When |
|---|---|
| **Flood** | A river gauge in your state is at Danger |
| **Thunderstorm** | A thunderstorm is forecast for your state's capital |
| **Rain** | Rain is falling now, or the chance today is 60% or more. Held back between 22:00 and 06:00 |
| **Official warning** | A MetMalaysia land warning in force names your state |

Each alert is sent once, then forgotten after six quiet hours, so a value hovering on a threshold does not repeat. Air quality never turns the card red, so it is not an alert. Turn alerts off any time in Settings.

## How it works

```mermaid
flowchart LR
  A["Government open data<br/>data.gov.my, OpenDOSM, JPS, MetMalaysia"] --> B["Collectors<br/>Python, GitHub Actions on a schedule"]
  B --> C[("Workers KV<br/>the latest figures")]
  C --> D["Cloudflare Worker<br/>serves the data and the app"]
  D --> E["RakyatLens in your browser<br/>Home, Discover, News, Grocery, Calculations"]
  D -- "every minute, production only" --> F["Alert check<br/>sends a push when a Heads-up rule trips"]
```

1. The collectors fetch public data on a schedule and write the latest figures to Workers KV.
2. The Worker serves those figures and the app's files. It never caches a figure in the browser's service worker, so each card shows its own date.
3. The app keeps the last good copy of each figure on your device and uses it only when the network fails, with its age shown.
4. If a source is missing, its card says "not available" and the rest of the page still loads.

> **Honest about the data:** RakyatLens does not predict prices, does not rank shops, and does not claim a cost of living by state, because the published data does not support those claims. Fuel answers need both the market and the BUDI95 price; if one is missing, the app says so.

## Data sources

RakyatLens uses public data only, fetched at run time. The main sources are the Government of Malaysia's open data portal ([data.gov.my](https://developer.data.gov.my)) and OpenDOSM (economy, jobs, prices, population and income), the MetMalaysia weather forecasts and warnings, the JPS flood gauges, PriceCatcher for groceries, Sebenarnya.my for fact checks, Open-Meteo for live weather and air quality, and OpenStreetMap contributors (ODbL) for place lookup. Each card names its source, and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) lists every dataset, its licence and its limits.

## Get started

**Using the live app**

1. Open **<https://rakyatlens.arifflutfi003.workers.dev>** on your phone or laptop. No account is needed.
2. Pick your state in the setup guide, or skip it and choose later in Settings.
3. Optional: turn on alerts, and add the app to your Home Screen.

**Running your own copy** needs a free Cloudflare account and a GitHub repository. The steps, written for the browser only, are in [docs/SETUP_CLOUDFLARE.md](docs/SETUP_CLOUDFLARE.md). In short:

- Add the repository secrets `CF_API_TOKEN` and `CF_ACCOUNT_ID`.
- Add the repository variable `KV_NAMESPACE_ID`. The collectors stay off until it exists.
- Add the repository variable `SITE_URL` (your public address) so the generated links are right.
- Run the collector workflows once, so the app has data.

To run it on your own computer:

```bash
npx wrangler dev                      # the app on http://localhost:8788
node --test tests/*.test.mjs          # unit tests
node tools/brand/check_contrast.mjs   # colour contrast after changing a colour token
```

## Tech stack

| Layer | Choice |
| --- | --- |
| App | Plain HTML, CSS and JavaScript modules, with no framework and no build step for the main code. Installable as a PWA with a service worker |
| Charts | [Chart.js](https://www.chartjs.org), loaded on demand |
| Hosting and API | [Cloudflare Workers](https://workers.cloudflare.com) and Workers KV, on the free plan |
| Data collectors | Python, run by [GitHub Actions](https://github.com/features/actions) on a schedule |
| Alerts | Web push, sent from the Worker |
| Tests | Node's built-in test runner, [pytest](https://pytest.org) for the collectors, and [Playwright](https://playwright.dev) in a headless browser |
| Cost | Free tiers only. The limits are written down in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |

## Project structure

```text
public/                 The app: index.html, the screens in rl/views/, rl/i18n/ (English and Bahasa Melayu)
public/rl/              Screens, data, alerts, the Ask box, the setup guide and the news page
public/sw.js            Service worker: the app shell is cached, figures are never cached
src/                    The Cloudflare Worker: the data API, the static files and the alert check
tools/                  Python and Node collectors, the brand tools and the site build helpers
tests/                  Unit tests (tests/*.test.mjs), browser tests (tests/e2e/) and collector tests
.github/workflows/      The scheduled collectors and the checks
docs/                   Product, features, architecture, data sources, style guide and setup
```

## Testing and quality

| Command | What it runs |
|---|---|
| `node --test tests/*.test.mjs` | Unit tests for the rules, the derivations and the shell |
| `NODE_PATH=$(npm root -g) node tests/e2e/shell.e2e.mjs` | One browser test file (run one at a time, as they share ports) |
| `node tools/brand/check_contrast.mjs` | The colour contrast of every text and background pair |

[docs/QUALITY.md](docs/QUALITY.md) lists every suite, what it covers and the last recorded result. [docs/VERIFICATION.md](docs/VERIFICATION.md) says what was tested and what was not.

Work goes through the `staging` branch first. `main` is the live site and changes by pull request only.

## Known gaps

- The Bahasa Melayu wording and the Bahasa Melayu tagline still need a review by a native speaker.
- The app has been tested in a headless browser. It has not yet been tested on a real phone or with a screen reader.
- Some datasets are published only at district or yearly level, so some cards show a year or a range rather than today's figure.
- Free tiers are not unlimited. The limits are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Docs

| Read this | For |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | What RakyatLens is, who it is for, and its principles |
| [docs/FEATURES.md](docs/FEATURES.md) | Each feature, what it shows, and its honest limits |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the pieces fit together, the data contract and the free-tier limits |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Where each number comes from, its licence and how old is too old |
| [docs/ALERTS.md](docs/ALERTS.md) | The alert rules, the setup guide and how notifications are sent |
| [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md) | Logo, colour, type, motion and accessibility |
| [docs/SETUP_CLOUDFLARE.md](docs/SETUP_CLOUDFLARE.md) | The one-time Cloudflare and GitHub setup |
| [docs/QUALITY.md](docs/QUALITY.md) and [docs/VERIFICATION.md](docs/VERIFICATION.md) | What was tested and what was not |
| [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/CHANGELOG.md](docs/CHANGELOG.md) | Stages and what changed |

## Contributing

Ideas and fixes are welcome. Open an issue first for anything large. If you find a figure that is wrong or a source that is missing its licence, please say so with a link.

## Credit

RakyatLens is a derivative of **MyGov Dashboard** (also published as *Malaysia at a Glance*) by **Faizal Zain** ([@mfaizalzain](https://github.com/mfaizalzain)), released under the MIT licence: <https://github.com/mfaizalzain/mygov>.

The data collectors, the Cloudflare Worker, the scheduled workflows, the dashboard and the tests started as that work, and this repository keeps the original git history so every commit stays attributed to its author. The unmodified licence is in [LICENSE](LICENSE); details and third-party notices are in [NOTICE.md](NOTICE.md). The upstream README, with its technical detail, is kept at [docs/ORIGINAL_README.md](docs/ORIGINAL_README.md). RakyatLens does not use the original author's accounts, domains or services.

## License and data

Code: MIT (see [LICENSE](LICENSE)). Data belongs to its publishers and is fetched at run time. See [NOTICE.md](NOTICE.md) and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).

<div align="center">

<br />

Made with care in Malaysia 🇲🇾 · **Made in Malaysia, Only for Malaysian.**

</div>
