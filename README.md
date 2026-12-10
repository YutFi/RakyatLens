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
| **Home** | *Today at a glance* for your area: a **Heads-up strip** (official weather warnings, river levels, air quality), a three-day rain outlook, petrol and a grocery insight. Below it, **Ask RakyatLens**: type a question such as "how much is petrol?" or "is inflation going up?" and get a short answer with its source. Answers are written rules, not AI, in English and Bahasa Melayu. |
| **Living** | Hero cards that open as pop-ups: a **petrol cost calculator** (market price or BUDI95), **Is pay keeping up with prices?** (inflation against the pay you type, always labelled an estimate) and **grocery prices** (dated, by district where the data allows). Also fuel price history, inflation and household income. |
| **Discover** | Hero cards that open as pop-ups: population, compare up to four states, districts, the economy and jobs, new vehicle registrations and the electric share, tourism arrivals. Each has an "Explain this" note and a chart, and can be shared by link. The original dashboard is kept as the optional **Explorer** at `/explorer`. |
| **Settings** | Language, light, dark or auto theme, a simple look without blur, your state and district (no GPS), install and offline status, sources and privacy. |

The app can be added to a phone's home screen and keeps its screens available offline; figures need a connection
to refresh and are shown with their age.

## How it works

Plain HTML, CSS and JavaScript with no framework and no build step, served by a Cloudflare Worker on the free plan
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
off, not deleted. The tourism collector is also off, so the tourism card says "not available" until it is turned on.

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
node --test tests/*.test.mjs     # unit tests
node tools/brand/check_contrast.mjs   # colour contrast after changing a token in public/rl/tokens.css
```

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
