#!/usr/bin/env python3
"""Upload / download RakyatLens collector data to Cloudflare KV.

Collectors (slow / health / radar) write JSON into public/ and, instead of
committing to git (which caused constant push races with manual edits), push
the data straight to KV. The Worker serves the KV copy with a static-file
fallback.

Modes:
  push [keys...] [--snap]
                  Upload public/{slow,health,radar,prices,geo,insights,forecasts}.json + feed.xml to
                  KV. Naming one or more keys restricts the upload to those.
                  Do that whenever a workflow regenerates only part of the set:
                  an unfiltered push also re-uploads the *git-committed* copies
                  of the files it did not touch, clobbering fresher KV values
                  written by another collector.
                  --snap also builds the SEO snapshot from embed_seo.snapshot()
                  and uploads it as the 'seo_snap' key (index.html splice).
  pull <key> <dest>  Download a KV key into a local file (used by the radar
                  collector to fetch its 7-day history before running).

Env:
  CF_API_TOKEN    Cloudflare API token (Workers KV Storage: Edit).
  CF_ACCOUNT_ID   Cloudflare account id.
  KV_NAMESPACE_ID Your KV namespace id (GitHub repository variable). Required.
                  There is deliberately no default: the original project's
                  namespace id was removed so a copy can never write to it.
  KV_REFRESH_MINUTES  Optional, default 30. A key whose content is unchanged is
                  not written again (KV allows 1,000 writes/day on the free
                  plan). If only the timestamp field changed, the write is
                  still skipped until the stored copy is this many minutes old,
                  so freshness checks never see data that is too old.
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = "https://api.cloudflare.com/client/v4"
FILES = {
    "slow": "public/slow.json",
    "series": "public/series.json",
    "health": "public/health.json",
    "radar": "public/radar.json",
    "prices": "public/prices.json",
    "geo": "public/geo.json",
    "insights": "public/insights.json",
    "forecasts": "public/forecasts.json",
    "cars": "public/cars.json",
    "tourism": "public/tourism.json",
    "hotel": "public/hotel.json",
    "travel": "public/travel.json",
    "rapid": "public/rapid_alerts.json",
    "traffic": "public/traffic.json",
    "traffic_incidents": "public/traffic_incidents.json",
    "fids": "public/fids.json",
    "election": "public/election.json",
    "aqi": "public/aqi.json",
    "flood": "public/flood.json",
    "feed": "public/feed.xml",
}


class KVNotFoundError(Exception):
    """Raised on HTTP 404 when allow_404=True is passed to api()."""


def api(method, path, body=None, allow_404=False, retries=3, parse=True):
    token = os.environ.get("CF_API_TOKEN", "")
    account = os.environ.get("CF_ACCOUNT_ID", "")
    ns = os.environ.get("KV_NAMESPACE_ID", "")
    if not token or not account or not ns:
        sys.exit("kv: CF_API_TOKEN, CF_ACCOUNT_ID and KV_NAMESPACE_ID must be set")
    url = f"{BASE}/accounts/{account}/storage/kv/namespaces/{ns}/{path}"
    data = None
    if body is not None:
        data = body if isinstance(body, bytes) else body.encode("utf-8")
    last_err = None
    for attempt in range(retries):
        if attempt:
            time.sleep(2 * attempt)
        req = urllib.request.Request(url, method=method)
        req.add_header("Authorization", f"Bearer {token}")
        if data is not None:
            req.add_header("Content-Type", "application/json")
            req.data = data
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read().decode("utf-8", "replace")
                # PUT/GET envelope vs raw value: KV returns the raw value as the
                # response body for value GETs. Try JSON first; fall back to raw.
                if not raw or not parse:
                    return raw
                try:
                    return json.loads(raw)
                except ValueError:
                    return raw
        except urllib.error.HTTPError as e:
            if allow_404 and e.code == 404:
                raise KVNotFoundError(f"{method} {path} -> 404")
            detail = e.read().decode("utf-8", "replace")[:300]
            last_err = f"kv: {method} {path} -> HTTP {e.code}: {detail}"
            if e.code != 429 and e.code < 500:
                sys.exit(last_err)
        except (urllib.error.URLError, OSError) as e:
            last_err = f"kv: {method} {path} -> {e}"
    sys.exit(last_err or f"kv: {method} {path} failed")


# Fields that change on every collector run without the data changing.
VOLATILE_FIELDS = ("updated", "generated", "fetched", "fetched_at", "ts")


def _stamp(doc):
    """Return the newest timestamp-like field of a JSON object as an aware
    datetime, or None. A bare date counts as midnight UTC."""
    if not isinstance(doc, dict):
        return None
    for f in VOLATILE_FIELDS:
        raw = doc.get(f)
        if not isinstance(raw, str):
            continue
        try:
            t = dt.datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except ValueError:
            continue
        return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)
    return None


def unchanged(old, new, now=None, refresh_minutes=30):
    """True when writing `new` over `old` would add nothing.

    Pure. Byte-identical content is always skipped. For JSON objects that
    differ only in volatile timestamp fields, the write is skipped only while
    the stored copy is younger than `refresh_minutes`, so a downstream
    freshness check can never see data that is older than that window."""
    if old is None:
        return False
    if old == new:
        return True
    try:
        a, b = json.loads(old), json.loads(new)
    except (TypeError, ValueError):
        return False
    if not isinstance(a, dict) or not isinstance(b, dict):
        return False
    strip = lambda d: {k: v for k, v in d.items() if k not in VOLATILE_FIELDS}
    if strip(a) != strip(b):
        return False
    stamp = _stamp(a)
    if stamp is None:
        return False
    now = now or dt.datetime.now(dt.timezone.utc)
    return (now - stamp) < dt.timedelta(minutes=refresh_minutes)


def get_raw(key):
    """Current value of a KV key as text, exactly as stored, or None if the
    key does not exist."""
    try:
        return api("GET", f"values/{key}", allow_404=True, parse=False)
    except KVNotFoundError:
        return None


def put(key, value, force=False):
    if not force:
        try:
            old = get_raw(key)
            refresh = int(os.environ.get("KV_REFRESH_MINUTES", "30"))
            if unchanged(old, value, refresh_minutes=refresh):
                print(f"kv: skipped {key} (unchanged, KV write saved)")
                return False
        except (Exception, SystemExit) as e:  # a failed comparison must never block a write
            print(f"kv: compare {key} failed ({e}); writing anyway")
    resp = api("PUT", f"values/{key}", value)
    if isinstance(resp, dict) and not resp.get("success"):
        sys.exit(f"kv: upload {key} failed: {resp.get('errors')}")
    print(f"kv: uploaded {key} ({len(value)} bytes)")
    return True


def push(include_snap=False, only=None):
    for key, path in FILES.items():
        if only and key not in only:
            continue
        try:
            with open(path, encoding="utf-8") as f:
                put(key, f.read())
        except OSError as e:
            print(f"kv: skip {path}: {e}")
    if include_snap:
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import embed_seo
            radar = embed_seo.load("public/radar.json")
            health = embed_seo.load("public/health.json")
            slow = embed_seo.load_slow()
            lines = embed_seo.snapshot(radar, health, slow)
            if lines:
                put("seo_snap", "\n".join(lines))
            else:
                print("kv: seo_snap skipped - no snapshot lines")
        except Exception as e:
            print(f"kv: seo_snap failed: {e}")


def pull(key, dest, allow_missing=False):
    try:
        resp = api("GET", f"values/{key}", allow_404=allow_missing)
    except KVNotFoundError:
        print(f"kv: {key} not in KV yet (404) - keeping local fallback")
        return False
    # KV returns the RAW value as the body. JSON-valued keys (slow.json etc.)
    # parse into a dict that has no "success" key - only treat a response as
    # an error envelope when it explicitly says success:false.
    if isinstance(resp, dict) and resp.get("success") is False:
        sys.exit(f"kv: pull {key} failed: {resp.get('errors')}")
    raw = resp if isinstance(resp, str) else json.dumps(resp)
    with open(dest, "w", encoding="utf-8") as f:
        f.write(raw)
    print(f"kv: pulled {key} -> {dest} ({len(raw)} bytes)")
    return True


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "push":
        only = [a for a in args[1:] if not a.startswith("--")]
        unknown = [k for k in only if k not in FILES]
        if unknown:
            sys.exit(f"kv: unknown key(s) {unknown}; known: {sorted(FILES)}")
        push(include_snap="--snap" in args, only=only or None)
    elif args and args[0] == "pull":
        allow_missing = "--allow-missing" in args[1:]
        pos = [a for a in args[1:] if not a.startswith("--")]
        if len(pos) != 2:
            sys.exit(__doc__)
        pull(pos[0], pos[1], allow_missing=allow_missing)
    else:
        sys.exit(__doc__)
