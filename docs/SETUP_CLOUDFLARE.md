# Cloudflare and GitHub setup (free plan, workers.dev)

Do this once. You never paste a token into a chat, an issue or a file in the repo.
Tokens go only into **GitHub repository secrets** (steps 4 and 5).
Menu names in dashboards change now and then. If a label differs slightly, look for the closest one.

What you end up with:

| Piece | Name | Where |
|---|---|---|
| Production Worker | `rakyatlens` | built from branch `main` |
| Staging Worker | `rakyatlens-staging` | built from branch `staging` |
| Data store (KV) | one namespace, e.g. `rakyatlens-data` | shared by both Workers |
| Collectors | GitHub Actions, core set only | write to KV |
| URL | `https://rakyatlens.<your-subdomain>.workers.dev` | free, no domain to buy |

## 1. Make `main` the default branch (GitHub)

Scheduled GitHub Actions only run from the **default branch**.

1. GitHub, repo **YutFi/RakyatLens** > **Settings** > **Branches**.
2. Under **Default branch**, press the switch arrows, pick **main**, confirm.

## 2. Find your Cloudflare account ID

1. Log in at <https://dash.cloudflare.com>.
2. **Workers & Pages** > **Overview**. Your **Account ID** is in the right-hand column. Keep this tab open.

## 3. Create the KV namespace

1. **Storage & Databases** > **KV** > **Create** (or **Create a namespace**).
2. Name: `rakyatlens-data`. Create it.
3. Copy the **Namespace ID** (a 32-character hex string).
4. In the repo, edit `wrangler.jsonc` and replace **both** `REPLACE_WITH_KV_NAMESPACE_ID` (top level and under `env.staging`) with that ID.
   The ID is not a secret. Commit it to the `staging` branch first (via a pull request), then to `main`.

## 4. Create the API token (KV only, nothing else)

1. Top right avatar > **My Profile** > **API Tokens** > **Create Token** > **Create Custom Token**.
2. Name: `rakyatlens-github-kv`.
3. **Permissions**: `Account` | `Workers KV Storage` | `Edit`. Add nothing else.
4. **Account Resources**: `Include` | your account only.
5. Optional: set an expiry date. IP filtering is not needed.
6. **Continue to summary** > **Create Token**. Copy the token once. It is shown only once.

## 5. Add GitHub secrets and variables

Repo > **Settings** > **Secrets and variables** > **Actions**.

**Secrets** tab > **New repository secret**:

| Name | Value |
|---|---|
| `CF_API_TOKEN` | the token from step 4 |
| `CF_ACCOUNT_ID` | the account ID from step 2 |

**Variables** tab > **New repository variable**:

| Name | Value | Required |
|---|---|---|
| `KV_NAMESPACE_ID` | the namespace ID from step 3 | **yes**. Collectors stay switched off until this exists |
| `SITE_URL` | your public URL, e.g. `https://rakyatlens.<sub>.workers.dev` | later, once you know it |
| `HOLIDAY_API_BASE` | a holiday API you are allowed to use | optional. Empty = no holiday data |

After you save the token, delete it from anywhere you pasted it (notes, clipboard history).

## 6. Connect the two Workers to GitHub (Cloudflare)

Repeat for each Worker. In **Workers & Pages** > **Create** > **Import a repository** (Workers Builds), pick **YutFi/RakyatLens**.

| | Production | Staging |
|---|---|---|
| Worker name | `rakyatlens` | `rakyatlens-staging` |
| Production branch | `main` | `staging` |
| Build command | leave empty | leave empty |
| Deploy command | `npx wrangler deploy` | `npx wrangler deploy --env staging` |

Each push to the branch deploys. The first deploy gives you the URL, shown as
`https://<worker-name>.<your-subdomain>.workers.dev`. Your subdomain is under **Workers & Pages** > **Account details** or **Subdomain**.
If Cloudflare asks to register a workers.dev subdomain, choose one (free).

If the staging build complains that the project name does not match the config name, use the same name in both places
(`rakyatlens-staging`) and tell me the exact message so I can adjust `wrangler.jsonc`.

## 7. Fill the data store for the first time

The site shows "data unavailable" for every dataset until the collectors have written to KV. This is deliberate.

1. Repo > **Actions** tab. If asked, enable workflows.
2. Run these **by hand**, one at a time, in this order (**Run workflow** button, branch `main`). Wait for each to finish (green):
   1. **Update Slow Data** (fuel, CPI, GDP, labour, population, FX). Must run first and in full. The scheduled "FX only" runs need its output.
   2. **Update Prices** (PriceCatcher; the longest run).
   3. **Update Geo** (district data).
   4. **Collect Live Hazards** (air quality, floods).
3. Open `https://<your-worker>.workers.dev/slow.json`. You should see JSON, not `data_unavailable`.

From then on the four core schedules run by themselves.

## 8. What stays switched off

Radar, news, insights, travel (Gemini), flight boards, Rapid KL, traffic, TomTom, election, and also BNM, health, cars, tourism and hotel
have **no schedule**. They can still be started by hand. To enable one later, uncomment its `schedule:` block in
`.github/workflows/` and think about KV writes first (free plan: **1,000 writes per day**, shared by everything).

Core set, estimated daily KV writes (upper bound, before the unchanged-data skip):
hazards 144 x 2 keys = 288, plus slow (4 runs), prices, geo. Roughly 300 of 1,000.
The uploader now skips a key when its data did not change (and, for timestamp-only changes, until the stored copy is 30 minutes old).

## 8b. Alerts (optional, free)

Alerts when the app is closed need one more secret, `VAPID_KEYS`. Nothing else changes and nothing is paid for. Steps: `docs/ALERTS.md`.

## 9. When you know your public URL

```bash
python3 tools/set_site_url.py https://rakyatlens.<sub>.workers.dev
git diff   # review: canonical, og:url, JSON-LD, sitemap, robots, llms.txt
```

Commit it, then set the `SITE_URL` variable (step 5).

## Safety checks

- Nothing in this repo contains the original author's KV namespace, domains or tokens. Check with:
  `git grep -nE "40812fc5|malaysia-at-a-glance|faizalmzain" -- . ':!NOTICE.md' ':!docs'`
  (expected: only credits and old planning docs). `tools/make_og.py` still carries the old name and is owned
  by the branding work. The root `README.md` is now the RakyatLens README; the upstream one is `docs/ORIGINAL_README.md`.
- Never commit `.dev.vars`. It is in `.gitignore`.
- If a token leaks: Cloudflare > My Profile > API Tokens > **Roll** or **Delete**, then update the GitHub secret.

## Pull request previews

Cloudflare's Git integration builds each pull request branch with `wrangler preview`, which needs a `previews` block in `wrangler.jsonc`. The block there points previews at the same KV namespace as production. That is safe because a preview has no `VAPID_KEYS` secret, so it cannot register anyone for alerts or send anything: apart from the alert registrations and the alert job's bookkeeping (`push:*`, `alerts:seen`, see `docs/ALERTS.md`) the Worker only reads KV, so a preview shows real collector data and cannot change it. If you ever want previews isolated, create a second namespace and put its id in `previews.kv_namespaces`.
