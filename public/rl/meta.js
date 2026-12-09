/* The one registry of every data source the app shows. Feeds the per-card source lines, the freshness
 * rules and the Data sources page in Settings (docs/DATA_SOURCES.md is the long form).
 * Text that needs translating is an i18n key (src_<id>_*); proper names and URLs are plain strings.
 *
 * Freshness is judged on the OBSERVATION date (the date the figure is about, e.g. the week a pump price
 * took effect), not only on when our collector last ran, so a collector that keeps re-publishing an
 * old file cannot make old numbers look current:
 *   age <= fresh                        -> "latest"
 *   fresh < age <= stale, or the collector itself is older than `collector` days -> "historical" (shown, labelled)
 *   age > stale                         -> "unavailable" (hidden; the card says so)
 * Days. Cold-start copies of the JSON in git are from August 2026 and are not deployed. */
export const SOURCES = {
  fuel: {
    file: "slow",
    source: "data.gov.my",
    url: "https://data.gov.my/data-catalogue/fuelprice",
    licence: "CC BY 4.0",
    fresh: 10, stale: 45, collector: 4,
  },
  cpi: {
    file: "series",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/cpi_headline",
    licence: "CC BY 4.0",
    fresh: 90, stale: 200, collector: 4,
  },
  jobs: {
    file: "series",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/lfs_month",
    licence: "CC BY 4.0",
    fresh: 90, stale: 200, collector: 4,
  },
  holidays: {
    file: "slow",
    source: "Third-party holiday calendar", sourceKey: "src_holidays_short",
    url: "https://github.com/YutFi/RakyatLens/blob/main/docs/DATA_SOURCES.md",
    licence: "see DATA_SOURCES.md",
    fresh: 120, stale: 400, collector: 7,
  },
  weather: {
    file: null,
    source: "Open-Meteo",
    url: "https://open-meteo.com/",
    licence: "CC BY 4.0, free for non-commercial use",
    fresh: 0, stale: 0, collector: 0,
  },
  income: {
    file: "slow",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/hh_income",
    licence: "CC BY 4.0",
    fresh: 1100, stale: 1700, collector: 4,      // a household survey, published about every two years
  },
  groceries: {
    file: "prices",
    source: "PriceCatcher (KPDN, via data.gov.my)",
    url: "https://data.gov.my/data-catalogue/pricecatcher",
    licence: "CC BY 4.0",
    fresh: 10, stale: 60, collector: 4,
  },
  districts: {
    file: "geo",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/population_district",
    licence: "CC BY 4.0",
    fresh: 800, stale: 1500, collector: 400,
  },
};

/* Discover screen sources (Stage 3B). Months and quarters are dated on their first day; yearly data on 1 January.
 * GDP is released about 7 weeks after a quarter ends, so a quarter stays "latest" until the next release is due. */
Object.assign(SOURCES, {
  population: {
    file: "slow",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/population_malaysia",
    licence: "CC BY 4.0",
    fresh: 800, stale: 1500, collector: 4,
  },
  states: {
    file: "geo",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/population_state",
    licence: "CC BY 4.0",
    fresh: 800, stale: 1500, collector: 400,
  },
  gdp: {
    file: "series",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/gdp_qtr_real",
    licence: "CC BY 4.0",
    fresh: 240, stale: 450, collector: 4,
  },
  labour: {
    file: "series",
    source: "OpenDOSM",
    url: "https://open.dosm.gov.my/data-catalogue/lfs_month",
    licence: "CC BY 4.0",
    fresh: 90, stale: 200, collector: 4,
  },
  tourism: {
    file: "tourism",
    source: "Tourism Malaysia",
    url: "https://data.tourism.gov.my/",
    licence: "see publisher terms",
    fresh: 100, stale: 220, collector: 45,
  },
  vehicles: {
    file: "series",
    source: "data.gov.my (JPJ)",
    url: "https://data.gov.my/data-catalogue/registrations_type_fuel",
    licence: "CC BY 4.0",
    fresh: 75, stale: 200, collector: 4,
  },
});

/* Heads-up strip on Home (live by the hour, judged in minutes in glance-data.js, so the day-based fields are not used). */
Object.assign(SOURCES, {
  warnings: {
    file: null,
    source: "MetMalaysia (via data.gov.my)",
    url: "https://developer.data.gov.my/realtime-api/weather",
    licence: "CC BY 4.0",
    fresh: 0, stale: 0, collector: 0,
  },
  flood: {
    file: null,
    source: "JPS Info Banjir",
    url: "https://publicinfobanjir.water.gov.my/",
    licence: "see publisher terms",
    fresh: 0, stale: 0, collector: 0,
  },
  aqi: {
    file: null,
    source: "Open-Meteo air quality model",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    licence: "CC BY 4.0, free for non-commercial use",
    fresh: 0, stale: 0, collector: 0,
  },
});

/* The order they appear on the Data sources page. */
export const SOURCE_ORDER = ["fuel", "cpi", "jobs", "income", "groceries", "weather", "warnings", "flood", "aqi", "holidays", "districts",
  "population", "states", "gdp", "labour", "tourism", "vehicles"];
