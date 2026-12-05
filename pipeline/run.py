"""Run the full pipeline: python -m pipeline.run [--data PATH_TO_UNZIPPED_PACK]

Steps
  1. load both Sentinel-2 periods, mask NoData / invalid SCL, compute indices
  2. pixel change rule inside the pilot boundary
  3. 8-connected sites, MMU filter, exact pixel-edge polygons (EPSG:32642)
  4. per-site statistics, review priority, reasons, evidence notes
  5. write outputs/ (summary, review queue CSV + GeoJSON, candidate_sites.gpkg)
  6. dev check (8 points) and the single 26-point sample check
  7. assets for the web review map (app/)
"""
import argparse
import json
import time
from collections import Counter
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

from . import config as C
from . import detect, export, geo, rank, validate, viewer


def log(msg, t0=[time.time()]):
    print(f"[{time.time() - t0[0]:6.1f}s] {msg}", flush=True)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", type=Path, default=C.DATA_DIR, help="unzipped uzspace_ch2_new_tashkent_pack folder")
    ap.add_argument("--out", type=Path, default=C.OUT_DIR)
    ap.add_argument("--no-app", action="store_true", help="skip web map assets")
    a = ap.parse_args(argv)
    data, out = a.data, a.out
    if not (data / C.S2_T1).exists():
        raise SystemExit(f"Data pack not found in {data}. Unzip uzspace_ch2_new_tashkent_pack.zip into data/ "
                         f"or pass --data PATH (see README.md).")
    out.mkdir(parents=True, exist_ok=True)

    log("loading Sentinel-2 periods")
    r1 = detect.load_period(data, C.S2_T1, C.SCL_T1)
    r2 = detect.load_period(data, C.S2_T2, C.SCL_T2)
    shape = r1.shape[:2]
    g = detect.grid(shape)
    i1, i2 = detect.indices(r1), detect.indices(r2)
    aoi = detect.aoi_mask(data, shape)
    valid = aoi & np.isfinite(r1[..., 0]) & np.isfinite(r2[..., 0])
    log(f"AOI {aoi.sum() * C.RES ** 2 / 1e6:.1f} km2, valid {valid.sum() * C.RES ** 2 / 1e6:.1f} km2")

    mask = detect.change_mask(i1, i2, valid)
    lab, n, n_raw = detect.label_sites(mask)
    log(f"change pixels {mask.sum():,}; groups {n_raw:,}; sites >= MMU {n:,}")

    log("road distance (OSM context)")
    road = detect.road_distance(data, shape)

    st = rank.site_stats(lab, n, i1, i2, road)
    total, parts = rank.score(st)
    order = np.argsort(-total, kind="stable")

    log("vectorising sites")
    queue, polys_by_site, site_index = [], {}, {}
    dist = None
    for rnk, i in enumerate(order, start=1):
        sid = f"CHG-{rnk:04d}"
        sl = st["slices"][i]
        sub = lab[sl] == (i + 1)
        polys = geo.vectorize_region(sub, sl[0].start, sl[1].start, g)
        # representative point guaranteed inside: centre of the most interior pixel
        dist = ndi.distance_transform_edt(np.pad(sub, 1))[1:-1, 1:-1]
        pr, pc = np.unravel_index(np.argmax(dist), dist.shape)
        x = C.GRID_X0 + (sl[1].start + pc + 0.5) * C.RES
        y = C.GRID_Y0 - (sl[0].start + pr + 0.5) * C.RES
        lon, lat = geo.utm42n_to_lonlat(x, y)
        cav = rank.caveats(st, i)
        ctype = rank.change_type(st, i)
        queue.append({
            "site_id": sid, "lat": round(float(lat), 6), "lon": round(float(lon), 6),
            "area_m2": float(st["area_m2"][i]), "period_1": C.PERIOD_1, "period_2": C.PERIOD_2,
            "priority_rank": rnk, "priority_score": round(float(total[i]), 2),
            "priority_reason": rank.priority_reason(st, i, parts, rnk, ctype),
            "status": "requires_review",
            "evidence_note": rank.evidence_note(st, i, cav),
            "change_type": ctype,
            "confidence": rank.confidence(st, i, parts, cav),
            "sensors_used": "S2",
            "_slice": sl,
        })
        polys_by_site[sid] = polys
        site_index[sid] = i + 1
    site_ids = [None] * n
    for q in queue:
        site_ids[site_index[q["site_id"]] - 1] = q["site_id"]

    # area check: polygon area must equal pixel area exactly
    poly_area = sum(geo._ring_area(r) for ps in polys_by_site.values() for p in ps for r in p)
    assert abs(poly_area - sum(q["area_m2"] for q in queue)) < 1.0, "polygon / pixel area mismatch"
    assert all(q["status"] == "requires_review" for q in queue)

    log("writing outputs/")
    export.write_csv(out / "review_queue.csv", queue, export.QUEUE_COLUMNS)
    export.write_queue_geojson(out / "review_queue.geojson", queue, polys_by_site)
    export.write_candidate_gpkg(out / "candidate_sites.gpkg", queue, polys_by_site)

    log("dev check (8 points, used for tuning)")
    dev = validate.check_points(data / C.DEV_POINTS, "label", lab, g, site_ids)
    export.write_csv(out / "dev_check.csv", dev,
                     ["point_id", "label", "stratum", "model_output", "category", "site_id", "distance_m", "lon", "lat"])

    log("26-point sample check (validation set, not used for tuning)")
    val = validate.check_points(data / C.VAL_POINTS, "suggested_label", lab, g, site_ids)
    export.write_csv(out / "validation_results.csv", val,
                     ["point_id", "suggested_label", "model_output", "category", "stratum", "site_id", "distance_m",
                      "lon", "lat"])
    counts = Counter(r["category"] for r in val)
    counts = {k: counts.get(k, 0) for k, _ in validate.CATEGORIES}
    assert sum(counts.values()) == len(val) == 26, counts
    export.write_summary(out / "summary_metrics.csv", queue, counts)

    params = {k: getattr(C, k) for k in dir(C) if k.isupper() and not k.endswith(("_DIR",)) and k not in ("ROOT",)}
    params = {k: (v if isinstance(v, (int, float, str, list, dict, tuple)) else str(v)) for k, v in params.items()}
    with open(out / "parameters.json", "w") as f:
        json.dump(params, f, indent=1, default=str)

    if not a.no_app:
        log("web map assets (app/data)")
        ad = C.APP_DATA_DIR
        bounds = viewer.write_overlays(r1, r2, ad)
        chip_info = viewer.write_chips(r1, r2, lab, queue, site_index, ad / "chips", C.TOP_N_CHIPS)
        vfeat = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
                  "properties": {k: r[k] for k in ("point_id", "suggested_label", "model_output", "category",
                                                   "site_id", "distance_m", "stratum")}} for r in val]
        viewer.write_json(ad / "validation_points.geojson", {"type": "FeatureCollection", "features": vfeat})
        aoi_rec = geo.read_gpkg(data / C.AOI)[0]["geometry"]
        rings = aoi_rec[1] if aoi_rec[0] == "Polygon" else aoi_rec[1][0]
        aoi_wgs = [np.round(np.c_[geo.utm42n_to_lonlat(r[:, 0], r[:, 1])], 6).tolist() for r in rings]
        total_area = sum(q["area_m2"] for q in queue)
        viewer.write_json(ad / "meta.json", {
            "title": "Construction Change Review Queue", "period_1": C.PERIOD_1, "period_2": C.PERIOD_2,
            "overlay_bounds": bounds, "chips_top_n": C.TOP_N_CHIPS, "chips": chip_info,
            "aoi": {"type": "Polygon", "coordinates": aoi_wgs},
            "summary": {"sites": len(queue), "area_m2": total_area, "area_ha": round(total_area / 1e4, 2),
                        "mmu_m2": C.MMU_M2, "validation": counts,
                        "by_type": dict(Counter(q["change_type"] for q in queue)),
                        "by_confidence": dict(Counter(q["confidence"] for q in queue))}})
        rank_of_label = np.zeros(n + 1, int)
        for q in queue:
            rank_of_label[site_index[q["site_id"]]] = q["priority_rank"]
        rank_of_label[0] = 10 ** 9
        viewer.overview_figure(r1, r2, lab, rank_of_label, C.ROOT / "docs" / "overview.jpg")
        viewer.contact_sheet(r1, r2, val, lab, g, C.ROOT / "docs" / "validation_contact_sheet.png", "suggested_label")
        viewer.contact_sheet(r1, r2, dev, lab, g, C.ROOT / "docs" / "dev_contact_sheet.png", "label")

    log(f"done: {len(queue)} sites, {sum(q['area_m2'] for q in queue) / 1e4:.1f} ha; validation {counts}")


if __name__ == "__main__":
    main()
