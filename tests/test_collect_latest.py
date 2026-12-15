"""Tests for tools/collect_latest.py: RSS parsing, the 24-hour window, soft-section filter, categories, snippets, ranking."""
import datetime as dt
import importlib.util
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("collect_latest", ROOT / "tools" / "collect_latest.py")
cl = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cl)

NOW = dt.datetime(2026, 12, 15, 2, 0, tzinfo=dt.timezone.utc)


def rss(items):
    body = "".join(
        f"<item><title>{t}</title><link>{l}</link><description>{d}</description><pubDate>{p}</pubDate></item>"
        for t, l, d, p in items)
    return f'<?xml version="1.0"?><rss version="2.0"><channel>{body}</channel></rss>'


class ParseTests(unittest.TestCase):
    def test_parses_items_and_skips_bad_links(self):
        text = rss([("Flood warning in Kelantan", "https://a.example/x", "<p>Water <b>rising</b></p>",
                     "Tue, 15 Dec 2026 01:00:00 +0000"),
                    ("No link", "javascript:alert(1)", "", "Tue, 15 Dec 2026 01:00:00 +0000")])
        items = cl.parse_rss(text, "a", "A", "en")
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["title"], "Flood warning in Kelantan")
        self.assertEqual(items[0]["published"], dt.datetime(2026, 12, 15, 1, 0, tzinfo=dt.timezone.utc))

    def test_snippet_is_short_and_plain(self):
        long = "<p>" + ("word " * 200) + "</p>"
        s = cl.snippet(long)
        self.assertLessEqual(len(s), cl.SNIPPET_CHARS + 1)
        self.assertNotIn("<", s)
        self.assertTrue(s.endswith("…"))


class CategoryTests(unittest.TestCase):
    def test_whole_word_matching(self):
        # "train" must not be read as "rain" (disaster), "business" not as "bus" (transport).
        self.assertEqual(cl.categorize("New train line opens", "")[0], "transport")
        self.assertEqual(cl.categorize("Business owners meet minister", "")[0], "politics")

    def test_bahasa_and_default(self):
        self.assertEqual(cl.categorize("Banjir di Kelantan", "")[0], "disaster")
        self.assertEqual(cl.categorize("Harga minyak naik", "")[0], "economy")
        self.assertEqual(cl.categorize("Kucing dan anjing", "")[0], "nation")


class BuildTests(unittest.TestCase):
    def fetcher_for(self, feeds, fail=()):
        def fetch(url):
            for sid, _n, feed_url, _l in cl.NEWS_FEEDS + [cl.FACT_CHECK_FEED]:
                if url == feed_url:
                    if sid in fail:
                        raise OSError("blocked")
                    return feeds.get(sid, rss([]))
            raise AssertionError("unexpected url " + url)
        return fetch

    def test_window_soft_filter_dedupe_and_attribution(self):
        fresh = "Mon, 15 Dec 2026 01:30:00 +0000"
        old = "Sun, 13 Dec 2026 01:30:00 +0000"
        feeds = {
            "malaymail": rss([
                ("Flood alert for Kelantan villages", "https://mm.example/flood", "Water levels rise.", fresh),
                ("Celebrity wedding in Kuala Lumpur", "https://mm.example/showbiz/wedding", "Stars.", fresh),
                ("Old story", "https://mm.example/old", "Old.", old)]),
            "freemalaysiatoday": rss([
                ("Kelantan flood alert for villages", "https://fmt.example/flood", "Rising water in Kelantan.", fresh)]),
            "sebenarnya": rss([("Claim about vaccines is false", "https://sebenarnya.example/fc", "Checked.", fresh)]),
        }
        data = cl.build(NOW, self.fetcher_for(feeds, fail=("kosmo",)))
        titles = [b["title"] for b in data["breaking"]]
        self.assertEqual(len(titles), 1, "same story from two outlets is shown once; soft and old items are dropped")
        self.assertEqual(data["breaking"][0]["source"] in ("Malay Mail", "Free Malaysia Today"), True)
        self.assertEqual(data["sources"]["kosmo"]["ok"], False)   # one failed outlet is reported, not fatal
        self.assertEqual(len(data["factChecks"]), 1)
        self.assertNotIn("snippet", data["factChecks"][0])        # fact checks are headline and link only
        self.assertTrue(data["breaking"][0]["url"].startswith("https://"))

    def test_caps_at_ten(self):
        items = [(f"Story number {i} about town {i}", f"https://mm.example/{i}", "Summary.", "Mon, 15 Dec 2026 01:30:00 +0000")
                 for i in range(25)]
        data = cl.build(NOW, self.fetcher_for({"malaymail": rss(items)}))
        self.assertLessEqual(len(data["breaking"]), cl.MAX_BREAKING)


if __name__ == "__main__":
    unittest.main()
