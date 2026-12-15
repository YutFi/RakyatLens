<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-horizontal-dark.svg">
    <img src="public/brand/logo-horizontal.svg" alt="RakyatLens" height="64">
  </picture>
</p>

# RakyatLens

**Malaysia, Made Useful.** (Bahasa Melayu, proposed: *Malaysia, Lebih Berguna.*)

<p align="center">
  <a href="https://rakyatlens.arifflutfi003.workers.dev"><img src="https://img.shields.io/badge/%E2%96%B6%20Open%20the%20live%20app-rakyatlens.arifflutfi003.workers.dev-1f4fe0?style=for-the-badge" alt="Open the live app"></a>
</p>

RakyatLens turns Malaysia's public data into plain answers to everyday questions: Is petrol more expensive this
week? Are grocery prices going up? Is pay keeping up with prices? Will it rain today? Every number shows its source,
its date and what it covers, and is marked live, latest, historical, estimate or official warning. If the data is
missing, the app says so instead of guessing.

> **RakyatLens is an independent personal project. It is not a government service, and it is not affiliated with,
> endorsed by or operated by any ministry or agency.** It uses no government logos.

It is built to be free to run and free to use: no account, no subscription, no paid APIs and no paid AI.
English and Bahasa Melayu, light and dark mode, installable as a phone app (PWA).

## What is in the app

| Screen | What you get |
|---|---|
| Tab | What you get |
|---|---|
| **Home** | *Today at a glance*, most urgent first: a **Heads-up strip** (official weather warnings, river levels, air quality), the **petrol** card (market RON95 and BUDI95 prices, dated, with a 52-week price chart you can hover or tap), **Since your last visit** when this browser has an earlier visit, **your area** once a state is saved, a three-day rain outlook, a grocery insight, **In brief** (the economy in a few lines) and links to the calculators. Above the cards, **Ask RakyatLens**: type a question such as "how much is petrol?" and get a short answer with its source. Answers are written rules, not AI, in English and Bahasa Melayu. |
| **Discover** | Malaysia's numbers in five categories, each card with its source and a chart where it helps: the **economy** (real GDP growth), **jobs**, **inflation** (headline CPI, and your state as a rate over time), **household income** (national, and your district where the data has it), **population and society**, **new vehicles**, **air quality** and the **states** compared. |
| **Grocery** | Everyday food prices from PriceCatcher, in four cards that open as pop-ups: the **basket index** over time, **biggest rises and falls**, the **price of one item** (with its picture), and **district price levels** (only districts with enough items and shops). |
| **Calculations** | Two calculators: **petrol cost** (a fill-up or a trip, at the market price, the BUDI95 price or a price you type) and **pay against prices** (the pay you type against the published CPI). Results are labelled as estimates. |
| **Settings** | Language (English or Bahasa Melayu), theme (auto, light or dark), a simple look without the glass effect, your state and district (no GPS needed), install and offline status, data sources, privacy and about. The original dashboard is linked here as the **Explorer** at `/explorer`. |

The app can be added to a phone's home screen and keeps its screens available offline. Figures need a connection
to refresh and are shown with their age; if a source is down, the card says so instead of showing an old number as current.

## How it works

Plain HTML, CSS and JavaScript with no framework and no build step for the app itself, served by a Cloudflare Worker on the free plan
(a `workers.dev` address). Python collectors run on GitHub Actions and write data to Cloudflare KV, and the Worker
serves it to the app. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

Four collectors are on, each a GitHub Actions workflow that can also be started by hand from the Actions tab:

| Workflow | What it collects | When |
|---|---|---|
| Update Slow Data | Fuel, finance, economy, population | Daily, about 20:35 Malaysia time (exchange rates also earlier in the day) |
| Update PriceCatcher Basket Index | Grocery basket prices | Daily |
| Update Geography | Population and constituencies | Monthly, weekly in the release window |
| Collect Live Hazards | Air quality and flood levels | Every 10 minutes |

The other collectors imported from the original project (news, traffic, flights, elections and so on) are switched
off, not deleted. The tourism and hotel collectors were removed.

## Run your own copy

Setup is in [docs/SETUP_CLOUDFLARE.md](docs/SETUP_CLOUDFLARE.md). In short:

- Add the repository secrets `CF_API_TOKEN` and `CF_ACCOUNT_ID`.
- Add the repository variable `KV_NAMESPACE_ID`. The collectors stay off until it exists.
- Add the repository variable `SITE_URL` (your public address, for example this site's `workers.dev` URL) so the
  generated SEO feed uses the right links.
- Run the four collector workflows once, so the app has data.

Run it locally:

```bash
npx wrangler dev                 # app on http://localhost:8788
node --test tests/*.test.mjs     # unit tests (237 at the Stage 9 run)
node tools/brand/check_contrast.mjs   # colour contrast after changing a token in public/rl/tokens.css
```

Browser checks run one file at a time, because they share ports. They need Playwright and Chromium, which the
sandbox provides:

```bash
NODE_PATH=$(npm root -g) node tests/e2e/shell.e2e.mjs   # any file in tests/e2e/
```

[docs/QUALITY.md](docs/QUALITY.md) lists every suite, what it covers and the last recorded result.

The `main` branch is the live site and is changed by pull request only. Work goes through `staging` first.

## Known gaps

- The Bahasa Melayu wording and the BM tagline still need a review by a native speaker.
- It has been tested in a headless browser, not yet on a real phone or with a screen reader.
- Prices are shown with their date and place. There is no "cheapest shop today" and no cost of living by state,
  because the data does not support those claims.
- Fuel answers need both the market price and the BUDI95 price. If one is missing the app says so.
- Free tiers are not unlimited; the limits are written down in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Credit

RakyatLens is a derivative of **MyGov Dashboard** (also published as *Malaysia at a Glance*) by
**Faizal Zain** ([@mfaizalzain](https://github.com/mfaizalzain)), released under the MIT licence:
<https://github.com/mfaizalzain/mygov>.

The data collectors, the Cloudflare Worker, the scheduled workflows, the dashboard and the tests started as that work,
and this repository keeps the original git history so every commit stays attributed to its author.
The unmodified licence is in [LICENSE](LICENSE); details and third-party notices are in [NOTICE.md](NOTICE.md).
The upstream README, with its technical detail, is kept at [docs/ORIGINAL_README.md](docs/ORIGINAL_README.md).
RakyatLens does not use the original author's accounts, domains or services.

## Documentation

| Read this | For |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | What RakyatLens is, who it is for, principles |
| [docs/FEATURES.md](docs/FEATURES.md) | Features, what each shows, and honest limits |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Structure, data contract, free-tier limits |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Where each number comes from |
| [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md) | Logo, colour, type, motion, accessibility |
| [docs/SETUP_CLOUDFLARE.md](docs/SETUP_CLOUDFLARE.md) | One-time Cloudflare and GitHub setup |
| [docs/VERIFICATION.md](docs/VERIFICATION.md) and [docs/QUALITY.md](docs/QUALITY.md) | What was tested and what was not |
| [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/CHANGELOG.md](docs/CHANGELOG.md) | Stages and what changed |

## Licence and data

Code: MIT (see [LICENSE](LICENSE)). Data belongs to its publishers (for example the Government of Malaysia through
[data.gov.my](https://developer.data.gov.my), and OpenStreetMap contributors under the ODbL for reverse geocoding)
and is fetched at run time. See [NOTICE.md](NOTICE.md) and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).
