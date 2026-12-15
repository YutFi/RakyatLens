#!/usr/bin/env python3
"""Latest News collector for the RakyatLens News page.

Reads the public RSS feeds of Malaysian outlets, keeps the Malaysia stories
from the last 24 hours, ranks them with keywords, and writes public/news.json:

  breaking     : up to 10 headlines. Each has a headline, a SHORT snippet (the
                 feed's own summary, cut to about 200 characters), the outlet
                 name, a link to the original article, the time, and a category.
  factChecks   : recent Sebenarnya.my fact checks (headline and link only).

Rules this file keeps on purpose:
  * No AI and no paid API. Ranking is by keyword, recency and how many outlets
    carry the same story. Stdlib only.
  * Full article text is never fetched or stored. Only the feed's own summary.
  * Every item links back to the outlet. An outlet whose feed fails is skipped
    and named in `sources`, never fatal.

Run:  python3 tools/collect_latest.py
Writes: public/news.json (uploaded to KV by the GitHub Action, key "news").
"""
import datetime as dt
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

OUT = "public/news.json"
UA = {"User-Agent": "RakyatLens/1.0 (news page; +https://github.com/yutfi/rakyatlens)"}
MYT = dt.timezone(dt.timedelta(hours=8))
MAX_AGE_HOURS = 24
MAX_BREAKING = 10
MAX_FACT_CHECKS = 5
FACT_CHECK_DAYS = 7
SNIPPET_CHARS = 200

# (id, outlet name, feed URL, language). Feeds that 404 are skipped at run time.
NEWS_FEEDS = [
    ("malaymail", "Malay Mail", "https://www.malaymail.com/feed/rss/malaysia", "en"),
    ("freemalaysiatoday", "Free Malaysia Today", "https://www.freemalaysiatoday.com/category/nation/feed/", "en"),
    ("malaysiakini", "Malaysiakini", "https://www.malaysiakini.com/rss/en/news.rss", "en"),
    ("thevibes", "The Vibes", "https://www.thevibes.com/rss", "en"),
    ("utusan", "Utusan Malaysia", "https://www.utusan.com.my/feed/", "ms"),
    ("kosmo", "Kosmo!", "https://www.kosmo.com.my/feed/", "ms"),
]
FACT_CHECK_FEED = ("sebenarnya", "Sebenarnya.my", "https://sebenarnya.my/feed/", "ms")

# Sections that are features, opinion or entertainment, not breaking news.
SOFT_PATHS = ("/showbiz/", "/hiburan/", "/entertainment/", "/celebrity/", "/travel/", "/pelancongan/",
              "/opinion/", "/pendapat/", "/kolumnis/", "/columnist/", "/lifestyle/", "/gaya-hidup/", "/sports/",
              "/sukan/", "/food/", "/makanan/")

# Category keywords, English and Bahasa Melayu. First match wins, in this order.
CATEGORIES = [
    ("disaster", "Disaster and weather", ["flood", "banjir", "landslide", "tanah runtuh", "haze", "jerebu", "storm",
                                          "ribut", "earthquake", "gempa", "rain", "hujan", "warning", "amaran"]),
    ("crime", "Crime and safety", ["police", "polis", "arrest", "tangkap", "crime", "jenayah", "murder", "bunuh",
                                   "robbery", "scam", "penipuan", "accident", "kemalangan", "fire", "kebakaran"]),
    ("health", "Health", ["health", "kesihatan", "hospital", "dengue", "denggi", "covid", "vaccine",
                         "vaksin", "outbreak", "wabak"]),
    ("economy", "Economy and prices", ["economy", "ekonomi", "ringgit", "inflation", "inflasi", "price", "harga",
                                       "petrol", "minyak", "fuel", "subsidy", "subsidi", "budget", "bajet", "gdp",
                                       "jobs", "pekerjaan", "wage", "gaji", "bank negara", "tax", "cukai"]),
    ("politics", "Politics", ["minister", "menteri", "parliament", "parlimen", "election", "pilihan raya", "government",
                              "kerajaan", "cabinet", "kabinet", "politik", "politics", "dewan", "policy", "dasar"]),
    ("transport", "Transport", ["lrt", "mrt", "bus", "bas", "train", "keretapi", "traffic", "jam", "highway", "lebuhraya",
                                "flight", "penerbangan", "toll", "tol"]),
]
DEFAULT_CATEGORY = ("nation", "Nation")

STOP = {"the", "a", "an", "of", "to", "in", "on", "and", "for", "with", "as", "is", "at", "by", "from", "after", "says",
        "dan", "yang", "di", "ke", "dari", "untuk", "dengan", "akan", "itu", "ini", "ada", "kata", "pada", "tidak"}


def fetch(url, timeout=20):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read().decode("utf-8", "replace")


def clean_text(s):
    s = html.unescape(s or "")
    s = re.sub(r"<[^>]+>", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def snippet(text, limit=SNIPPET_CHARS):
    text = clean_text(text)
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return cut + "…"


def parse_pubdate(raw):
    if not raw:
        return None
    try:
        d = dt.datetime.strptime(raw.strip(), "%a, %d %b %Y %H:%M:%S %z")
    except ValueError:
        try:
            d = dt.datetime.fromisoformat(raw.strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=dt.timezone.utc)
    return d.astimezone(dt.timezone.utc)


def parse_rss(text, source_id, source_name, lang):
    """Return a list of items from an RSS 2.0 document. Never raises on one bad item."""
    out = []
    root = ET.fromstring(text)
    for it in root.iter("item"):
        title = clean_text(it.findtext("title") or "")
        link = (it.findtext("link") or "").strip()
        if not title or not re.match(r"^https?://", link, re.I):
            continue
        out.append({
            "title": title,
            "url": link,
            "summary": (it.findtext("description") or ""),
            "published": parse_pubdate(it.findtext("pubDate")),
            "source": source_name,
            "sourceId": source_id,
            "lang": lang,
        })
    return out


def is_soft(url):
    u = (url or "").lower()
    return any(p in u for p in SOFT_PATHS)


def categorize(title, summary):
    blob = f" {title.lower()} {clean_text(summary).lower()} "
    for key, label, words in CATEGORIES:
        # Whole words only, so "rain" does not match "train" and "bus" does not match "business".
        if any(re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", blob) for w in words):
            return key, label
    return DEFAULT_CATEGORY


def tokens(title):
    words = re.findall(r"[a-z0-9]+", title.lower())
    return {w for w in words if len(w) > 2 and w not in STOP}


def rank(items, now):
    """Score each story: recency, then how many outlets carry the same story. Keeps the best per story."""
    scored = []
    for it in items:
        age_h = max(0.0, (now - it["published"]).total_seconds() / 3600) if it["published"] else MAX_AGE_HOURS
        t = tokens(it["title"])
        peers = sum(1 for o in items if o is not it and o["sourceId"] != it["sourceId"]
                    and len(t & tokens(o["title"])) >= max(3, len(t) // 2))
        score = (MAX_AGE_HOURS - min(age_h, MAX_AGE_HOURS)) + 6 * min(peers, 3)
        scored.append((score, it))
    scored.sort(key=lambda p: p[0], reverse=True)
    picked, seen = [], []
    for _, it in scored:
        t = tokens(it["title"])
        if any(len(t & s) >= max(3, len(t) // 2) for s in seen):
            continue   # the same story from another outlet
        seen.append(t)
        picked.append(it)
        if len(picked) >= MAX_BREAKING:
            break
    return picked


def to_iso(d):
    return d.astimezone(MYT).isoformat(timespec="minutes") if d else None


def build(now, fetcher=fetch):
    sources = {}
    items = []
    for sid, name, url, lang in NEWS_FEEDS:
        try:
            got = parse_rss(fetcher(url), sid, name, lang)
            sources[sid] = {"name": name, "ok": True, "items": len(got)}
        except Exception as e:  # one outlet down must not stop the page
            sources[sid] = {"name": name, "ok": False, "error": type(e).__name__}
            continue
        for it in got:
            if it["published"] is None or (now - it["published"]).total_seconds() > MAX_AGE_HOURS * 3600:
                continue
            if is_soft(it["url"]):
                continue
            items.append(it)

    picked = rank(items, now)
    breaking = []
    for it in picked:
        cat, label = categorize(it["title"], it["summary"])
        breaking.append({
            "title": it["title"],
            "snippet": snippet(it["summary"]),
            "source": it["source"],
            "url": it["url"],
            "published": to_iso(it["published"]),
            "category": cat,
            "categoryLabel": label,
            "lang": it["lang"],
        })

    fact_checks = []
    sid, name, url, lang = FACT_CHECK_FEED
    try:
        for it in parse_rss(fetcher(url), sid, name, lang):
            if it["published"] and (now - it["published"]).total_seconds() <= FACT_CHECK_DAYS * 86400:
                fact_checks.append({"title": it["title"], "source": name, "url": it["url"],
                                    "published": to_iso(it["published"])})
        sources[sid] = {"name": name, "ok": True, "items": len(fact_checks)}
    except Exception as e:
        sources[sid] = {"name": name, "ok": False, "error": type(e).__name__}
    fact_checks.sort(key=lambda f: f["published"] or "", reverse=True)

    return {
        "generated": now.astimezone(MYT).isoformat(timespec="minutes"),
        "windowHours": MAX_AGE_HOURS,
        "breaking": breaking,
        "factChecks": fact_checks[:MAX_FACT_CHECKS],
        "sources": sources,
        "note": "Headlines and short summaries from each outlet's public feed. Open the link for the full story.",
    }


def main():
    now = dt.datetime.now(dt.timezone.utc)
    data = build(now)
    if not data["breaking"]:
        sys.stderr.write("no breaking stories in the window; not overwriting " + OUT + "\n")
        sys.exit(1)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"wrote {OUT}: {len(data['breaking'])} stories, {len(data['factChecks'])} fact checks")


if __name__ == "__main__":
    main()
