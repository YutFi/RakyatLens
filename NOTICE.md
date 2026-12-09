# Notice and credits

RakyatLens is a derivative of **MyGov Dashboard** (also published as *Malaysia at a Glance*),
created by **Faizal Zain** (GitHub: [@mfaizalzain](https://github.com/mfaizalzain)).

- Original repository: <https://github.com/mfaizalzain/mygov>
- Imported with its full git history (391 commits as of upstream commit `0699606`, 2026-12-09).
  Authorship of every imported commit is preserved. Run `git log` or `git shortlog -sn` to see it.
- Original licence: MIT, Copyright (c) 2026 Faizal Zain. The unmodified licence text is in [`LICENSE`](LICENSE)
  and must stay with every copy of this code.

RakyatLens is **not** affiliated with, endorsed by, or operated by the original author. It does not use the
original author's Cloudflare account, KV namespace, domains or services. Any such reference is a bug: please
open an issue.

## What was inherited

The data collectors (`tools/`), Cloudflare Worker (`src/index.js`), scheduled workflows (`.github/workflows/`),
the dashboard (`public/app.js`, `public/styles.css`, `public/index.html`), service worker and tests
all started as the original author's work. Changes made after the import are recorded in the git history,
which starts at the point where the original history ends.

## Third-party components (unchanged by this project)

- [Chart.js](https://www.chartjs.org/) (MIT) and [Leaflet](https://leafletjs.com/) (BSD-2-Clause),
  self-hosted under `public/vendor/`. Their licence headers are kept in the files.

## Data sources and attribution

Data is fetched at run time from official and public sources. It is not owned by this project.
The upstream licence of each source applies. Examples:

- Open data portal of the Government of Malaysia (data.gov.my): fuel prices, CPI, GDP, labour force,
  income and population, weather forecasts, PriceCatcher. Published under CC BY 4.0 per the portal.
- Department of Statistics Malaysia (DOSM), Bank Negara Malaysia (BNM), Tourism Malaysia, JPJ.
- Malaysian Meteorological Department (MET Malaysia) warnings and forecasts.
- Department of Irrigation and Drainage (JPS) flood gauges.
- Open-Meteo (weather and air quality), USGS (earthquakes), OpenStreetMap contributors (maps and geocoding).

A per-dataset source and licence table will live in `docs/DATA_SOURCES.md` (owned by the documentation work).
