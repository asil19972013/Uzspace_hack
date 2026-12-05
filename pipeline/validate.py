"""Point-to-detection matching for the dev check and the 26-point sample check."""
import numpy as np

from . import config as C
from . import geo

CATEGORIES = [
    ("supported_detections", "Supported detections"),
    ("false_positives", "False positives"),
    ("missed_changes", "Missed changes"),
    ("correctly_unchanged", "Correctly unchanged"),
    ("uncertain_cases", "Uncertain cases"),
]


def nearest_site(lab, g, x, y, max_m=C.MATCH_DISTANCE_M):
    """Return (site_index, distance_m) of the nearest site pixel square within max_m.

    distance 0 means the point lies inside a site polygon. The polygons are exact
    pixel outlines, so the distance to a polygon equals the distance to its
    nearest pixel square."""
    r, c = g.rowcol(x, y)
    k = int(np.ceil(max_m / C.RES)) + 1
    best = (0, np.inf)
    H, W = lab.shape
    for rr in range(max(0, r - k), min(H, r + k + 1)):
        for cc in range(max(0, c - k), min(W, c + k + 1)):
            s = lab[rr, cc]
            if s == 0:
                continue
            x0, y1 = g.xy(rr, cc)
            x1, y0 = x0 + C.RES, y1 - C.RES
            dx = max(x0 - x, 0.0, x - x1)
            dy = max(y0 - y, 0.0, y - y1)
            d = float(np.hypot(dx, dy))
            if d < best[1]:
                best = (int(s), d)
    if best[1] <= max_m:
        return best
    return 0, best[1]


def category(label, flagged):
    if label == "uncertain":
        return "uncertain_cases"
    if label == "construction_change":
        return "supported_detections" if flagged else "missed_changes"
    return "false_positives" if flagged else "correctly_unchanged"


def check_points(path, label_col, lab, g, site_ids):
    rows = []
    for rec in geo.read_gpkg(path):
        x, y = rec["geometry"][1]
        s, d = nearest_site(lab, g, x, y)
        flagged = s > 0
        label = rec[label_col]
        rows.append({
            "point_id": rec["point_id"],
            label_col: label,
            "stratum": rec.get("stratum"),
            "model_output": "requires_review" if flagged else "not_flagged",
            "category": category(label, flagged),
            "site_id": site_ids[s - 1] if flagged else "",
            "distance_m": round(d, 1) if np.isfinite(d) else "",
            "lon": rec["lon"], "lat": rec["lat"],
            "x": x, "y": y,
        })
    return rows
