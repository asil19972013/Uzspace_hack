"""Consistency checks on the committed outputs/ files (the challenge contract)."""
import csv
import json
from pathlib import Path

import pytest

from pipeline import geo

OUT = Path(__file__).resolve().parents[2] / "outputs"


def _csv(name):
    with open(OUT / name, encoding="utf-8") as f:
        return list(csv.DictReader(f))


@pytest.fixture(scope="module")
def queue():
    return _csv("review_queue.csv")


def test_queue_columns_and_status(queue):
    tpl = ["site_id", "lat", "lon", "area_m2", "period_1", "period_2", "priority_rank", "priority_reason",
           "status", "evidence_note"]
    assert list(queue[0].keys())[:len(tpl)] == tpl
    assert all(r["status"] == "requires_review" for r in queue)
    assert all(r["period_1"] == "2023-08-17" and r["period_2"] == "2025-08-16" for r in queue)
    assert all(float(r["area_m2"]) >= 1000 for r in queue)
    assert [int(r["priority_rank"]) for r in queue] == list(range(1, len(queue) + 1))
    assert all(r["priority_reason"].strip() for r in queue[:20])


def test_no_legal_wording():
    for name in ["review_queue.csv", "summary_metrics.csv", "validation_results.csv"]:
        text = (OUT / name).read_text(encoding="utf-8").lower()
        assert "illegal" not in text and "unpermitted" not in text


def test_summary_matches_queue(queue):
    s = {r["metric"]: r["value"] for r in _csv("summary_metrics.csv")}
    assert int(s["candidate_change_sites_count"]) == len(queue)
    total = sum(float(r["area_m2"]) for r in queue)
    assert abs(float(s["candidate_change_total_area_m2"]) - total) < 1
    assert abs(float(s["candidate_change_total_area_ha"]) - total / 1e4) < 1e-3
    diag = [int(s[k]) for k in s if k.startswith("diag_")]
    assert len(diag) == 5 and sum(diag) == 26


def test_validation_results():
    rows = _csv("validation_results.csv")
    assert len(rows) == 26
    assert sum(r["suggested_label"] == "uncertain" for r in rows) == 6
    assert all(r["category"] == "uncertain_cases" for r in rows if r["suggested_label"] == "uncertain")


def test_gpkg_matches_queue(queue):
    recs = geo.read_gpkg(OUT / "candidate_sites.gpkg")
    assert len(recs) == len(queue)
    by_id = {r["site_id"]: r for r in recs}
    for q in queue:
        rec = by_id[q["site_id"]]
        area = sum(geo._ring_area(r) for p in rec["geometry"][1] for r in p)
        assert abs(area - float(q["area_m2"])) < 1e-3
        # lat/lon representative point lies inside the site polygon
        x, y = geo.lonlat_to_utm42n(float(q["lon"]), float(q["lat"]))
        inside = any(geo._point_in_ring(x, y, p[0]) and not any(geo._point_in_ring(x, y, h) for h in p[1:])
                     for p in rec["geometry"][1])
        assert inside, q["site_id"]


def test_geojson_matches_queue(queue):
    gj = json.loads((OUT / "review_queue.geojson").read_text(encoding="utf-8"))
    assert [f["properties"]["site_id"] for f in gj["features"]] == [q["site_id"] for q in queue]
