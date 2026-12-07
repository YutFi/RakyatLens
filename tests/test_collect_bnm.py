"""Tests for tools/collect_bnm.py.

The network is never touched: only the pure merge/build logic is exercised,
because that is the part that must not lose an OPR decision between runs. The
fetch path is exercised for real by the scheduled workflow.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))

import collect_bnm  # noqa: E402


def row(date, level, change=0.0):
    return {"date": date, "level": level, "change": change}


def test_merge_is_a_union_newest_first():
    existing = [row("2025-07-09", 2.75), row("2025-01-22", 3.0)]
    fresh = [row("2026-11-05", 2.75), row("2025-01-22", 3.0)]
    merged = collect_bnm.merge_opr(existing, fresh)
    assert [r["date"] for r in merged] == ["2026-11-05", "2025-07-09", "2025-01-22"]


def test_merge_never_shortens_history():
    existing = [row("2021-11-03", 1.75), row("2022-01-20", 1.75)]
    # a run that only managed the current year must not drop the older rows
    assert len(collect_bnm.merge_opr(existing, [row("2026-11-05", 2.75)])) == 3


def test_merge_prefers_the_fresh_value_for_a_shared_date():
    merged = collect_bnm.merge_opr([row("2025-01-22", 2.75)], [row("2025-01-22", 3.0)])
    assert merged == [row("2025-01-22", 3.0)]


def test_merge_tolerates_missing_dates():
    assert collect_bnm.merge_opr([{"level": 2.75}], [row("2026-11-05", 2.75)]) == [row("2026-11-05", 2.75)]


def test_build_opr_keeps_past_years_and_refetches_current_year(monkeypatch):
    """Past years already in KV are not re-fetched, but the current year is always queried."""
    calls = []

    def fake_fetch(path, retries=3):
        calls.append(path)
        return {"data": [{"date": "2026-11-05", "new_opr_level": 2.75, "change_in_opr": 0}],
                "meta": {"last_updated": "2026-11-10 00:44:02"}}

    monkeypatch.setattr(collect_bnm, "fetch", fake_fetch)
    monkeypatch.setattr(collect_bnm.time, "sleep", lambda *_: None)
    import datetime
    existing = [row(f"{y}-01-22", 2.75) for y in (2026, 2025, 2024, 2023, 2022, 2021)]
    doc = collect_bnm.build_opr(existing, today=datetime.date(2026, 11, 27))
    assert calls == ["/opr/year/2026"]       # current year always checked for new MPC decisions
    assert len(doc["rows"]) == 7
    assert doc["rows"][0]["date"] == "2026-11-05"
    assert doc["partial"] is False
    assert doc["series"] == "opr"


def test_build_opr_flags_a_missing_current_year(monkeypatch):
    def fake_fetch(path, retries=3):
        if "2026" in path:
            raise RuntimeError("403")
        return {"data": [{"date": "2025-07-09", "new_opr_level": 2.75, "change_in_opr": -0.25}],
                "meta": {"last_updated": "2025-07-10 00:00:00"}}

    monkeypatch.setattr(collect_bnm, "fetch", fake_fetch)
    monkeypatch.setattr(collect_bnm.time, "sleep", lambda *_: None)
    import datetime
    doc = collect_bnm.build_opr([], today=datetime.date(2026, 11, 27))
    assert doc["partial"] is True            # the workflow retries on this flag
    assert 2026 in doc["missing_years"]
    assert doc["rows"][0]["change"] == -0.25


def test_build_gold_shape(monkeypatch):
    monkeypatch.setattr(collect_bnm, "fetch", lambda path, retries=3: {
        "data": {"effective_date": "2026-11-27",
                 "one_oz": {"buying": 14983, "selling": 15605},
                 "half_oz": {"buying": 7492, "selling": 7950},
                 "quarter_oz": {"buying": 3746, "selling": 4048}},
        "meta": {"last_updated": "2026-11-27 09:32:02"},
    })
    doc = collect_bnm.build_gold()
    assert doc["date"] == "2026-11-27"
    assert doc["one_oz"] == {"buying": 14983.0, "selling": 15605.0}
    assert doc["series"] == "gold"
