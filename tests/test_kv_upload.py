"""kv_upload: skip KV writes when the data has not changed (free plan: 1,000 writes/day)."""
import datetime as dt
import json
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "tools"))
import kv_upload  # noqa: E402

NOW = dt.datetime(2026, 12, 9, 12, 0, tzinfo=dt.timezone.utc)


def doc(updated, **extra):
    return json.dumps({"updated": updated, "stations": [1, 2, 3], **extra})


def test_missing_key_is_written():
    assert kv_upload.unchanged(None, doc("2026-12-09T11:59:00+00:00"), NOW) is False


def test_identical_bytes_are_skipped_even_when_old():
    old = doc("2026-12-01T00:00:00+00:00")
    assert kv_upload.unchanged(old, old, NOW) is True


def test_only_timestamp_changed_and_stored_copy_is_fresh_is_skipped():
    old = doc("2026-12-09T11:50:00+00:00")
    new = doc("2026-12-09T12:00:00+00:00")
    assert kv_upload.unchanged(old, new, NOW) is True


def test_only_timestamp_changed_but_stored_copy_is_old_is_written():
    old = doc("2026-12-09T10:00:00+00:00")
    new = doc("2026-12-09T12:00:00+00:00")
    assert kv_upload.unchanged(old, new, NOW) is False


def test_content_changed_is_written_even_when_stored_copy_is_fresh():
    old = doc("2026-12-09T11:55:00+00:00")
    new = json.dumps({"updated": "2026-12-09T12:00:00+00:00", "stations": [1, 2, 4]})
    assert kv_upload.unchanged(old, new, NOW) is False


def test_non_json_that_differs_is_written():
    assert kv_upload.unchanged("<rss>a</rss>", "<rss>b</rss>", NOW) is False


def test_non_json_identical_is_skipped():
    assert kv_upload.unchanged("<rss>a</rss>", "<rss>a</rss>", NOW) is True


def test_no_timestamp_field_never_uses_the_relaxed_rule():
    old = json.dumps({"a": 1, "generated": "not a date"})
    new = json.dumps({"a": 1, "generated": "also not"})
    assert kv_upload.unchanged(old, new, NOW) is False


def test_put_skips_the_write_when_unchanged(monkeypatch, capsys):
    calls = []
    stored = doc("2026-12-09T12:00:00+00:00")
    monkeypatch.setattr(kv_upload, "get_raw", lambda key: stored)
    monkeypatch.setattr(kv_upload, "api", lambda *a, **k: calls.append(a) or {"success": True})
    assert kv_upload.put("aqi", stored) is False
    assert calls == []
    assert "skipped aqi" in capsys.readouterr().out


def test_put_writes_when_changed(monkeypatch):
    calls = []
    monkeypatch.setattr(kv_upload, "get_raw", lambda key: doc("2026-01-01T00:00:00+00:00"))
    monkeypatch.setattr(kv_upload, "api", lambda *a, **k: calls.append(a) or {"success": True})
    assert kv_upload.put("aqi", doc("2026-12-09T12:00:00+00:00", extra=1)) is True
    assert calls and calls[0][0] == "PUT"


def test_put_writes_when_the_comparison_fails(monkeypatch):
    calls = []

    def boom(key):
        raise SystemExit("kv: GET failed")

    monkeypatch.setattr(kv_upload, "get_raw", boom)
    monkeypatch.setattr(kv_upload, "api", lambda *a, **k: calls.append(a) or {"success": True})
    assert kv_upload.put("aqi", "{}") is True
    assert calls


def test_namespace_id_has_no_default(monkeypatch):
    monkeypatch.delenv("KV_NAMESPACE_ID", raising=False)
    monkeypatch.setenv("CF_API_TOKEN", "x")
    monkeypatch.setenv("CF_ACCOUNT_ID", "y")
    with pytest.raises(SystemExit) as e:
        kv_upload.api("GET", "values/x")
    assert "KV_NAMESPACE_ID" in str(e.value)
    assert not hasattr(kv_upload, "NAMESPACE_ID")
