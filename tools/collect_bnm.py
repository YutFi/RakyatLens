#!/usr/bin/env python3
"""Collect Bank Negara Malaysia's OpenAPI series into Cloudflare KV.

Two series that api.data.gov.my does not carry and that the dashboard now
shows in its Finance section:

  bnm_opr   Overnight Policy Rate decisions. /public/opr/year/{year} returns
            one row per Monetary Policy Committee decision, so a change history
            is assembled from the last few years.
  bnm_gold  Kijang Emas bullion coin prices (buying/selling, three sizes),
            republished by Bank Negara from Maybank.

Why a collector and not the Worker: api.bnm.gov.my sits behind Cloudflare's bot
management. A request from inside a Worker carries a TLS fingerprint and headers
that get answered with the "Just a moment..." challenge (403), while a plain
HTTP client from a GitHub runner is served normally. The Worker therefore only
ever reads KV; this script is the only thing that talks to Bank Negara.

Merging, not overwriting: each run fetches a few years and merges them into what
KV already holds, so a throttled or partial run can never shorten the history.
Bank Negara 403s a burst and then serves the same request a moment later, hence
the retry and the pacing between year calls.

Env:
  CF_API_TOKEN     Cloudflare API token (Workers KV Storage: Edit)
  CF_ACCOUNT_ID    Cloudflare account id
  KV_NAMESPACE_ID  Optional override of the mygov namespace id

Usage:
  python3 tools/collect_bnm.py            # fetch, merge, push to KV
  python3 tools/collect_bnm.py --dry-run  # fetch + merge, print, write nothing
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import date

BASE = "https://api.bnm.gov.my/public"
ACCEPT = "application/vnd.BNM.API.v1+json"
UA = "mygov-dashboard/1.0 (+https://malaysia-at-a-glance.com)"
KEY_OPR = "bnm_opr"
KEY_GOLD = "bnm_gold"
OPR_YEARS = 6          # how far back the chart's history reaches
RETRIES = 3
PAUSE = 1.0            # seconds between upstream calls


def fetch(path: str, retries: int = RETRIES) -> dict:
    """GET a BNM endpoint, retrying the transient 403/5xx answers."""
    last = None
    for attempt in range(retries):
        if attempt:
            time.sleep(PAUSE * (attempt + 1))
        req = urllib.request.Request(f"{BASE}{path}", headers={
            "Accept": ACCEPT,
            "User-Agent": UA,
        })
        try:
            with urllib.request.urlopen(req, timeout=45) as r:
                body = json.loads(r.read().decode("utf-8"))
            if not body.get("data"):
                raise ValueError("no data")
            return body
        except (urllib.error.HTTPError, urllib.error.URLError, ValueError, OSError) as e:
            last = e
    raise RuntimeError(f"{path}: {last}")


def merge_opr(existing: list, rows: list) -> list:
    """Union OPR rows by decision date, newest first.

    Kept as a pure function so the merge - the part that must never lose a
    decision - is covered by tests/test_collect_bnm.py without touching the
    network.
    """
    by_date = {}
    for r in existing or []:
        if isinstance(r, dict) and r.get("date"):
            by_date[str(r["date"])] = r
    for r in rows or []:
        if isinstance(r, dict) and r.get("date"):
            by_date[str(r["date"])] = r
    return [by_date[d] for d in sorted(by_date, reverse=True)]


def build_opr(existing_rows: list, today: date | None = None) -> dict:
    today = today or date.today()
    have = {str(r.get("date", ""))[:4] for r in existing_rows or []}
    rows = list(existing_rows or [])
    updated = None
    missing = []
    for year in range(today.year, today.year - OPR_YEARS, -1):
        # Past years are immutable once stored in KV; the current year must
        # always be queried so later MPC meetings in the same year are picked up.
        if year < today.year and str(year) in have:
            continue
        try:
            page = fetch(f"/opr/year/{year}")
        except RuntimeError as e:
            print(f"bnm: opr {year} skipped ({e})", file=sys.stderr)
            missing.append(year)
            continue
        time.sleep(PAUSE)
        for r in page["data"]:
            if r.get("date"):
                rows.append({
                    "date": r["date"],
                    "level": None if r.get("new_opr_level") is None else float(r["new_opr_level"]),
                    "change": None if r.get("change_in_opr") is None else float(r["change_in_opr"]),
                })
        updated = (page.get("meta") or {}).get("last_updated") or updated
    rows = merge_opr([], rows)
    if not rows:
        raise RuntimeError("no OPR rows collected")
    partial = not str(today.year) in {r["date"][:4] for r in rows}
    return {
        "series": "opr",
        "saved": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "updated": updated,
        "partial": partial,
        "missing_years": missing,
        "rows": rows,
    }


def build_gold() -> dict:
    page = fetch("/kijang-emas")
    d = page["data"]
    if not d.get("effective_date"):
        raise RuntimeError("kijang-emas: no effective_date")

    def coin(k):
        return None if not d.get(k) else {
            "buying": float(d[k]["buying"]),
            "selling": float(d[k]["selling"]),
        }

    return {
        "series": "gold",
        "saved": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "updated": (page.get("meta") or {}).get("last_updated"),
        "date": d["effective_date"],
        "one_oz": coin("one_oz"),
        "half_oz": coin("half_oz"),
        "quarter_oz": coin("quarter_oz"),
    }


def existing_rows(key: str) -> list:
    """Rows already in KV, so a partial run cannot shorten the history."""
    if not (os.environ.get("CF_API_TOKEN") and os.environ.get("CF_ACCOUNT_ID")):
        print("bnm: no KV credentials - starting from an empty history", file=sys.stderr)
        return []
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import kv_upload
        raw = kv_upload.api("GET", f"values/{key}")
        if isinstance(raw, dict) and raw.get("success") is False:
            return []
        doc = raw if isinstance(raw, dict) else json.loads(raw or "{}")
        return doc.get("rows") or []
    except (Exception, SystemExit) as e:     # first run (404), or an empty key
        print(f"bnm: no existing {key} in KV ({e})", file=sys.stderr)
        return []


def push(key: str, payload: dict) -> None:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import kv_upload
    kv_upload.put(key, json.dumps(payload, separators=(",", ":")))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", help="fetch and print, write nothing")
    args = ap.parse_args()

    failed = False
    opr = None
    try:
        opr = build_opr(existing_rows(KEY_OPR))
        print(f"bnm: opr {len(opr['rows'])} decisions, newest {opr['rows'][0]['date']} "
              f"at {opr['rows'][0]['level']}% (partial={opr['partial']})")
    except Exception as e:
        print(f"bnm: opr failed ({e})", file=sys.stderr)
        failed = True

    gold = None
    try:
        gold = build_gold()
        one = gold.get("one_oz") or {}
        print(f"bnm: gold {gold['date']} 1oz buy {one.get('buying')} sell {one.get('selling')}")
    except Exception as e:
        print(f"bnm: gold failed ({e})", file=sys.stderr)
        failed = True

    if args.dry_run:
        print(json.dumps({"bnm_opr": opr, "bnm_gold": gold}, indent=1)[:1200])
        print("bnm: dry run - nothing uploaded")
        return 1 if failed else 0

    if opr is not None:
        push(KEY_OPR, opr)
    if gold is not None:
        push(KEY_GOLD, gold)
    if opr is not None or gold is not None:
        print("bnm: KV updated")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
