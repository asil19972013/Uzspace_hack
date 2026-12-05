"""Baseline comparison: plain vegetation-loss differencing with the same MMU and matching rule.

python -m pipeline.baseline [--data PATH]

The baseline is fixed in advance (a textbook NDVI-loss rule) and is reported only
as a reference point next to our method. Its result was NOT used to change any
parameter of the main pipeline."""
import argparse
from collections import Counter

import numpy as np

from . import config as C
from . import detect, export, validate

BASELINE_DNDVI = 0.15     # NDVI loss >= 0.15
BASELINE_NDVI_T2 = 0.30   # and not vegetated in T2


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=C.DATA_DIR)
    a = ap.parse_args(argv)
    from pathlib import Path
    data = Path(a.data)
    r1 = detect.load_period(data, C.S2_T1, C.SCL_T1)
    r2 = detect.load_period(data, C.S2_T2, C.SCL_T2)
    i1, i2 = detect.indices(r1), detect.indices(r2)
    shape = r1.shape[:2]
    g = detect.grid(shape)
    aoi = detect.aoi_mask(data, shape)
    rows = []
    variants = {
        "baseline_ndvi_loss": ((i1["ndvi"] - i2["ndvi"]) >= BASELINE_DNDVI) & (i2["ndvi"] <= BASELINE_NDVI_T2),
        "our_rule": detect.change_mask(i1, i2, np.ones(shape, bool)),
    }
    for name, m in variants.items():
        lab, n, _ = detect.label_sites(m & aoi)
        ids = [f"S{k}" for k in range(1, n + 1)]
        val = validate.check_points(data / C.VAL_POINTS, "suggested_label", lab, g, ids)
        cnt = Counter(r["category"] for r in val)
        rows.append({"method": name, "sites": n, "area_ha": round(float((lab > 0).sum()) * C.RES ** 2 / 1e4, 1),
                     **{k: cnt.get(k, 0) for k, _ in validate.CATEGORIES}})
        print(rows[-1])
    export.write_csv(C.OUT_DIR / "baseline_comparison.csv", rows, list(rows[0].keys()))


if __name__ == "__main__":
    main()
