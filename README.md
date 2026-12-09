<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-horizontal-dark.svg">
    <img src="public/brand/logo-horizontal.svg" alt="RakyatLens" height="64">
  </picture>
</p>

# RakyatLens

**Malaysia, Made Useful.** (Bahasa Melayu, proposed: *Malaysia, Lebih Berguna.*)

RakyatLens turns Malaysia's public data into plain answers to everyday questions: Is petrol more expensive this
week? How do grocery prices compare in my district, and as of when? Will it rain today? Is inflation going up or down?
Every number shows its source, its date and what it covers, and is marked live, latest, historical, estimate or
official warning.

> **RakyatLens is an independent personal project. It is not a government service, and it is not affiliated with,
> endorsed by or operated by any ministry or agency.** It uses no government logos.

It is built to be free to run and free to use: no account, no subscription, no paid APIs and no paid AI.
English and Bahasa Melayu, light and dark mode, installable as a phone app (PWA).

## Status

Work is done one stage at a time. Today the repository holds the imported data pipeline and Worker, the original
dashboard (which will become an optional **Explorer** page), and the new identity, design system and documentation.
The new phone-first screens are not built yet (Stage 3). See [docs/ROADMAP.md](docs/ROADMAP.md) for stages and
[docs/CHANGELOG.md](docs/CHANGELOG.md) for what changed.

## Credit

RakyatLens is a derivative of **MyGov Dashboard** (also published as *Malaysia at a Glance*) by
**Faizal Zain** ([@mfaizalzain](https://github.com/mfaizalzain)), released under the MIT licence:
<https://github.com/mfaizalzain/mygov>.

The data collectors, the Cloudflare Worker, the scheduled workflows, the dashboard and the tests started as that work,
and this repository keeps the original git history so every commit stays attributed to its author.
The unmodified licence is in [LICENSE](LICENSE); details and third-party notices are in [NOTICE.md](NOTICE.md).
The upstream README, with its technical detail, is kept at [docs/ORIGINAL_README.md](docs/ORIGINAL_README.md).
RakyatLens does not use the original author's accounts, domains or services.

## How it works

Plain HTML, CSS and JavaScript with no framework and no build step, served by a Cloudflare Worker (free plan, a
`workers.dev` address). Python collectors run on GitHub Actions and write data to Cloudflare KV. The Worker serves
the data and proxies a few calls. Only the core collectors are on (fuel, prices, geo, hazards); the rest are switched
off, not deleted. Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documentation

| Read this | For |
|---|---|
| [docs/PRODUCT.md](docs/PRODUCT.md) | What RakyatLens is, who it is for, principles |
| [docs/FEATURES.md](docs/FEATURES.md) | Features, what each shows, and honest limits |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Structure, data contract, free-tier limits |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Where each number comes from |
| [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md) | Logo, colour, type, motion, accessibility |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Stages and open questions |
| [docs/SETUP_CLOUDFLARE.md](docs/SETUP_CLOUDFLARE.md) | One-time Cloudflare and GitHub setup |
| [docs/AUDIT.md](docs/AUDIT.md) | The Stage 1 audit |

A live style guide is at `/rl/styleguide.html` once the Worker is running.

## Run it locally

```bash
npx wrangler dev
```

Serves on <http://localhost:8788>. To check colour contrast after changing a token in `public/rl/tokens.css`:

```bash
node tools/brand/check_contrast.mjs
```

Production and staging deploys, secrets and the data store are set up as described in
[docs/SETUP_CLOUDFLARE.md](docs/SETUP_CLOUDFLARE.md).

## Honest limits

- Prices are shown with their date and place. There is no "cheapest shop today" and no cost of living by state,
  because the data does not support those claims.
- Fuel answers need both the market price and the BUDI95 price. If one is missing the app says so.
- Explanations are written rules, not generative AI.
- Free tiers are not unlimited; the limits are written down in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Licence and data

Code: MIT (see [LICENSE](LICENSE)). Data belongs to its publishers (for example the Government of Malaysia through
[data.gov.my](https://developer.data.gov.my), and OpenStreetMap contributors under the ODbL for reverse geocoding)
and is fetched at run time. See [NOTICE.md](NOTICE.md) and [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md).
