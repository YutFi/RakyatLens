#!/usr/bin/env python3
"""Replace the placeholder site URL with your real public URL.

    python3 tools/set_site_url.py https://rakyatlens.<your-subdomain>.workers.dev

Rewrites the canonical/Open Graph/JSON-LD/sitemap/robots URLs that ship with the
placeholder host https://rakyatlens.example (a reserved name that never
resolves). Run it once after you know the public URL, review `git diff`, and
commit. Also set the SITE_URL repository variable so the collectors that build
the SEO snapshot and the RSS feed use the same host.
"""
import pathlib
import sys

PLACEHOLDER = "https://rakyatlens.example"
FILES = ["public/index.html", "public/explorer.html", "public/robots.txt", "public/sitemap.xml",
         "public/llms.txt", "public/feed.xml"]


def main(argv):
    if len(argv) != 2 or not argv[1].startswith("https://"):
        sys.exit(__doc__)
    new = argv[1].rstrip("/")
    root = pathlib.Path(__file__).resolve().parent.parent
    for rel in FILES:
        p = root / rel
        text = p.read_text(encoding="utf-8")
        n = text.count(PLACEHOLDER)
        p.write_text(text.replace(PLACEHOLDER, new), encoding="utf-8")
        print(f"{rel}: {n} replaced")


if __name__ == "__main__":
    main(sys.argv)
