import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))

from collect_slow import parse_mycal_holidays


# ── parse_mycal_holidays (mycal payload shaping) ──────────────────────
def test_holiday_shape_and_sort():
    rows = parse_mycal_holidays([
        {"date": "2026-08-31", "name": {"en": "National Day"},
         "states": ["kuala-lumpur", "selangor", "johor", "kedah", "kelantan",
                    "terengganu", "perlis", "pahang", "perak", "sabah",
                    "sarawak", "melaka", "negeri-sembilan", "wp-putrajaya",
                    "wp-labuan", "pulau-pinang"]},
        {"date": "2026-08-25", "name": {"en": "Maulidur Rasul"},
         "states": ["kuala-lumpur", "selangor", "johor", "kedah", "kelantan",
                    "terengganu", "perlis", "pahang", "perak", "sabah",
                    "sarawak", "melaka", "negeri-sembilan", "wp-putrajaya",
                    "wp-labuan", "pulau-pinang"]},
    ])
    assert [r[0] for r in rows] == ["2026-08-25", "2026-08-31"]   # sorted
    assert rows[0][1] == "Maulidur Rasul"
    assert rows[1][3][:2] == ["kuala-lumpur", "selangor"]          # states kept
    assert len(rows[1][3]) == 16                                   # federal = all


def test_holiday_major_flag():
    rows = parse_mycal_holidays([
        {"date": "2026-02-17", "name": {"en": "Chinese New Year's Day"},
         "states": ["selangor", "kuala-lumpur"]},
        {"date": "2026-01-01", "name": {"en": "New Year's Day"},
         "states": ["selangor", "kuala-lumpur"]},
    ])
    by_date = {r[0]: r for r in rows}
    assert by_date["2026-02-17"][2] == 1      # CNY is major (travel-moving)
    assert by_date["2026-01-01"][2] == 0      # NYD is not


def test_holiday_drops_observances_and_states():
    rows = parse_mycal_holidays([
        {"date": "2026-02-14", "name": {"en": "Valentine's Day"},
         "states": ["selangor", "kuala-lumpur"]},   # NOT_HOLIDAYS -> dropped
        {"date": "2026-05-01", "name": {"en": "Labour Day"},
         "states": ["selangor", "kuala-lumpur"]},   # kept
        {"date": "2026-06-01", "name": {"en": "No States Day"},
         "states": []},                              # no states -> dropped
    ])
    assert [r[1] for r in rows] == ["Labour Day"]


def test_holiday_ignores_missing_name():
    rows = parse_mycal_holidays([
        {"date": "2026-07-01", "name": {}, "states": ["selangor"]},
    ])
    assert rows == []


def test_holiday_empty_payload_is_safe():
    assert parse_mycal_holidays(None) == []
    assert parse_mycal_holidays([]) == []
