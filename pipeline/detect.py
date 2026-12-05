"""Load the two Sentinel-2 periods, apply the change rule and build candidate sites."""
import numpy as np
import tifffile
from scipy import ndimage as ndi

from . import config as C
from . import geo

np.seterr(divide="ignore", invalid="ignore")


def grid(shape):
    return geo.Grid(C.GRID_X0, C.GRID_Y0, C.RES, shape)


def load_period(data_dir, s2_path, scl_path):
    """Return reflectance (H, W, 6) float32 with NaN for NoData / invalid SCL."""
    dn = tifffile.imread(data_dir / s2_path)
    scl = tifffile.imread(data_dir / scl_path)
    refl = dn.astype("float32") / C.SCALE
    bad = (dn == C.NODATA).any(axis=-1) | np.isin(scl, C.SCL_INVALID)
    refl[bad] = np.nan
    return refl


def _nd(a, b):
    """Normalised difference with a guard against division by zero."""
    s = a + b
    out = np.full(a.shape, np.nan, dtype="float32")
    ok = s > 0
    out[ok] = (a[ok] - b[ok]) / s[ok]
    return out


def indices(refl):
    """Spectral indices used by the rule. Band order: B02 B03 B04 B08 B11 B12."""
    b02, b03, b04, b08, b11, b12 = (refl[..., i] for i in range(6))
    swir_ratio = np.where(b11 > 0, b12 / np.where(b11 > 0, b11, 1), np.nan)
    return {
        "ndvi": _nd(b08, b04),                 # vegetation
        "ndbi": _nd(b11, b08),                 # built-up
        "bsi": _nd(b11 + b04, b08 + b02),      # bare soil
        "mndwi": _nd(b03, b11),                # water
        "vis": (b02 + b03 + b04) / 3.0,        # visible brightness
        "redness": _nd(b04, b02),              # yellow/red (fields, steppe) vs grey (concrete)
        "swir_ratio": swir_ratio.astype("float32"),  # B12/B11, low for dry vegetation
    }


def aoi_mask(data_dir, shape):
    rec = geo.read_gpkg(data_dir / C.AOI)[0]
    gtype, coords = rec["geometry"]
    rings = coords if gtype == "Polygon" else [r for p in coords for r in p]
    return geo.rasterize_polygon(rings, grid(shape))


def change_mask(i1, i2, valid):
    """Pixel rule (see config.py for the reasoning behind each threshold)."""
    changed = ((i1["ndvi"] - i2["ndvi"]) >= C.CHANGE_DNDVI_MIN) | ((i2["vis"] - i1["vis"]) >= C.CHANGE_DVIS_MIN)
    built_t2 = ((i2["ndvi"] <= C.NDVI_T2_MAX)
                & (i2["swir_ratio"] >= C.SWIR_RATIO_T2_MIN)
                & (i2["redness"] <= C.REDNESS_T2_MAX)
                & (i2["vis"] >= C.VIS_T2_MIN)
                & (i2["mndwi"] < C.MNDWI_T2_MAX))
    return changed & built_t2 & valid


def label_sites(mask):
    """8-connected groups, then drop groups below the MMU. Returns (labels, n)."""
    structure = np.ones((3, 3), bool) if C.CONNECTIVITY == 8 else None
    lab, n = ndi.label(mask, structure=structure)
    sizes = np.bincount(lab.ravel())
    min_px = int(np.ceil(C.MMU_M2 / (C.RES * C.RES)))
    keep = sizes >= min_px
    keep[0] = False
    # relabel kept groups 1..m in a stable order
    new_id = np.zeros(len(sizes), np.int32)
    new_id[keep] = np.arange(1, keep.sum() + 1)
    return new_id[lab], int(keep.sum()), int(n)


def road_distance(data_dir, shape):
    """Distance (m) from each pixel to the nearest drivable OSM road (context only)."""
    g = grid(shape)
    roads = np.zeros(shape, bool)
    for rec in geo.read_gpkg(data_dir / C.ROADS):
        if not rec.get("is_drivable") or rec["geometry"] is None:
            continue
        gtype, coords = rec["geometry"]
        lines = coords if gtype == "MultiLineString" else [coords]
        for ln in lines:
            for (x0, y0), (x1, y1) in zip(ln[:-1], ln[1:]):
                n = max(2, int(np.hypot(x1 - x0, y1 - y0) / (C.RES / 2)) + 1)
                xs, ys = np.linspace(x0, x1, n), np.linspace(y0, y1, n)
                r, c = g.rowcol(xs, ys)
                ok = (r >= 0) & (r < shape[0]) & (c >= 0) & (c < shape[1])
                roads[r[ok], c[ok]] = True
    return ndi.distance_transform_edt(~roads) * C.RES
