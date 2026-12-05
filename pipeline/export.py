"""Write the required outputs/ files."""
import csv
import json

import numpy as np

from . import config as C
from . import geo

QUEUE_COLUMNS = ["site_id", "lat", "lon", "area_m2", "period_1", "period_2", "priority_rank",
                 "priority_reason", "status", "evidence_note", "change_type", "confidence",
                 "sensors_used", "priority_score"]


def write_csv(path, rows, columns):
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)


def _round_polys(polys, nd):
    return [[np.round(r, nd).tolist() for r in p] for p in polys]


def polys_to_wgs84(polys):
    out = []
    for p in polys:
        rings = []
        for r in p:
            lon, lat = geo.utm42n_to_lonlat(r[:, 0], r[:, 1])
            rings.append(np.c_[lon, lat])
        out.append(rings)
    return out


def write_queue_geojson(path, queue, polys_by_site):
    feats = []
    for q in queue:
        wgs = polys_to_wgs84(polys_by_site[q["site_id"]])
        feats.append({"type": "Feature",
                      "properties": {k: q[k] for k in QUEUE_COLUMNS},
                      "geometry": {"type": "MultiPolygon", "coordinates": _round_polys(wgs, 6)}})
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "name": "review_queue",
                   "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:OGC:1.3:CRS84"}},
                   "features": feats}, f, separators=(",", ":"))


def write_candidate_gpkg(path, queue, polys_by_site):
    cols = [("site_id", "TEXT"), ("area_m2", "REAL"), ("area_ha", "REAL"), ("priority_rank", "INTEGER"),
            ("priority_score", "REAL"), ("status", "TEXT"), ("change_type", "TEXT"), ("confidence", "TEXT"),
            ("period_1", "TEXT"), ("period_2", "TEXT"), ("sensors_used", "TEXT"), ("priority_reason", "TEXT"),
            ("evidence_note", "TEXT")]
    rows = []
    for q in queue:
        attrs = (q["site_id"], q["area_m2"], round(q["area_m2"] / 10000, 4), q["priority_rank"], q["priority_score"],
                 q["status"], q["change_type"], q["confidence"], q["period_1"], q["period_2"], q["sensors_used"],
                 q["priority_reason"], q["evidence_note"])
        rows.append((attrs, polys_by_site[q["site_id"]]))
    geo.write_gpkg_polygons(path, "candidate_sites", cols, rows, srs_id=C.CRS_EPSG)


def write_summary(path, queue, counts):
    total = float(sum(q["area_m2"] for q in queue))
    rows = [
        ("candidate_change_sites_count", len(queue), "count",
         f"All 8-connected sites >= MMU {C.MMU_M2} m2 inside 01_aoi/pilot_boundary.gpkg"),
        ("candidate_change_total_area_m2", round(total, 1), "m2", "Computed in EPSG:32642 (10 m pixels x 100 m2)"),
        ("candidate_change_total_area_ha", round(total / 10000, 4), "ha", "Total area divided by 10000"),
        ("diag_supported_detections", counts["supported_detections"], "count",
         "Reference=construction_change / Queue=requires_review"),
        ("diag_false_positives", counts["false_positives"], "count", "Reference=unchanged / Queue=requires_review"),
        ("diag_missed_changes", counts["missed_changes"], "count", "Reference=construction_change / Not flagged"),
        ("diag_correctly_unchanged", counts["correctly_unchanged"], "count", "Reference=unchanged / Not flagged"),
        ("diag_uncertain_cases", counts["uncertain_cases"], "count", "Reference=uncertain (any model output)"),
    ]
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["metric", "value", "unit", "notes"])
        w.writerows(rows)
