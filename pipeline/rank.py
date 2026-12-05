"""Per-site statistics, review priority, change type, confidence and text notes."""
import numpy as np
from scipy import ndimage as ndi

from . import config as C


def _clip01(x, lo, hi):
    return np.clip((np.asarray(x, float) - lo) / (hi - lo), 0.0, 1.0)


def site_stats(lab, n, i1, i2, road_dist):
    idx = np.arange(1, n + 1)
    px = ndi.sum(np.ones_like(lab), lab, idx)
    st = {"pixels": px.astype(int), "area_m2": px * C.RES * C.RES}

    def mean(a):
        return ndi.mean(np.nan_to_num(a), lab, idx)

    st["ndvi1"], st["ndvi2"] = mean(i1["ndvi"]), mean(i2["ndvi"])
    st["ndbi1"], st["ndbi2"] = mean(i1["ndbi"]), mean(i2["ndbi"])
    st["bsi2"] = mean(i2["bsi"])
    st["vis1"], st["vis2"] = mean(i1["vis"]), mean(i2["vis"])
    st["swir_ratio2"] = mean(i2["swir_ratio"])
    st["redness2"] = mean(i2["redness"])
    st["mndwi1"] = mean(i1["mndwi"])
    st["d_ndvi"] = st["ndvi2"] - st["ndvi1"]
    st["d_vis"] = st["vis2"] - st["vis1"]
    st["built_share"] = ndi.mean((np.nan_to_num(i2["ndbi"]) >= 0.05).astype(float), lab, idx)
    st["vis2_std"] = ndi.standard_deviation(np.nan_to_num(i2["vis"]), lab, idx)
    st["road_m"] = ndi.minimum(road_dist, lab, idx)

    # texture: local 3x3 std of visible brightness. Construction adds roads, roofs and
    # spoil heaps (rough surface); ploughed or bare fields stay smooth.
    def local_std(a):
        a = np.nan_to_num(a)
        m = ndi.uniform_filter(a, 3)
        return np.sqrt(np.maximum(ndi.uniform_filter(a * a, 3) - m * m, 0))
    st["tex1"] = ndi.mean(local_std(i1["vis"]), lab, idx)
    st["tex2"] = ndi.mean(local_std(i2["vis"]), lab, idx)
    # brightest 5% of the site in 2025: concrete, metal roofs, fresh fill are very bright
    vis2 = np.nan_to_num(i2["vis"])
    order = np.argsort(lab.ravel(), kind="stable")
    labs_sorted = lab.ravel()[order]
    vals_sorted = vis2.ravel()[order]
    starts = np.searchsorted(labs_sorted, idx)
    ends = np.searchsorted(labs_sorted, idx, side="right")
    st["vis2_p95"] = np.array([np.percentile(vals_sorted[a:b], 95) for a, b in zip(starts, ends)])

    # shape: share of pixels on the boundary (thin/linear objects -> close to 1)
    inner = ndi.binary_erosion(lab > 0, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]]))
    edge = (lab > 0) & ~inner
    st["edge_share"] = ndi.mean(edge.astype(float), lab, idx)
    # rectangularity of the bounding box fill (fields are compact and blocky)
    sl = ndi.find_objects(lab)
    bbox_px = np.array([(s[0].stop - s[0].start) * (s[1].stop - s[1].start) for s in sl])
    st["bbox_fill"] = px / bbox_px
    st["slices"] = sl
    return st


def score(st):
    w = C.PRIORITY_WEIGHTS
    parts = {
        "area": _clip01(np.log10(st["area_m2"]), np.log10(C.MMU_M2), np.log10(C.AREA_SCORE_MAX_M2)),
        "structure": (_clip01(st["tex2"], 0.006, 0.016) + _clip01(st["vis2_p95"], 0.17, 0.28)) / 2.0,
        "brightening": _clip01(st["d_vis"], 0.0, 0.12),
        "green_loss": _clip01(st["ndvi1"], 0.20, 0.60),
        "road": 1.0 - _clip01(st["road_m"], 0.0, C.ROAD_FAR_M),
    }
    total = sum(w[k] * parts[k] for k in w)
    return 100.0 * total, parts


def change_type(st, i):
    a, edge = st["area_m2"][i], st["edge_share"][i]
    if edge >= 0.85 and a >= 2000:
        return "road"
    if a >= 50_000:
        return "earthworks" if st["ndbi2"][i] < 0.08 else "other"
    if st["ndbi2"][i] >= 0.08 and st["vis2"][i] >= 0.17:
        return "building_footprint"
    if st["vis2"][i] >= 0.20:
        return "paved_surface"
    if st["bsi2"][i] >= 0.12:
        return "earthworks"
    return "other"


def caveats(st, i):
    out = []
    if st["tex2"][i] < 0.008 and st["vis2_p95"][i] < 0.20:
        out.append("smooth, uniform surface without bright structures: may be a ploughed or bare field")
    if st["mndwi1"][i] > -0.05:
        out.append("wet or riverbed surface in 2023: may be a river or canal bank change")
    if st["d_vis"][i] < 0.02 and st["d_ndvi"][i] > -0.10:
        out.append("weak brightness/vegetation change: may be a surface already bare in 2023")
    if st["ndvi1"][i] < 0.25 and st["ndbi1"][i] >= 0.05 and st["tex1"][i] >= 0.012 and st["tex2"][i] < 0.8 * st["tex1"][i]:
        out.append("surface already looked built or bare and rough in 2023 and became smoother: possible demolition "
                   "or regrading, not necessarily a new build")
    if st["edge_share"][i] >= 0.85 and st["ndvi1"][i] < 0.20 and st["d_vis"][i] < 0.06:
        out.append("thin strip on a surface that was already bare in 2023: may be resurfacing of an existing road or track")
    if st["area_m2"][i] < 2000:
        out.append("near the 10 m pixel limit: footprint and shape are approximate")
    return out


def confidence(st, i, parts, cav):
    strong = parts["structure"][i] >= 0.5 and st["area_m2"][i] >= 5000
    if cav and not strong:
        return "uncertain"
    if strong and not cav:
        return "high"
    return "medium"


def priority_reason(st, i, parts, rank, ctype=None):
    a = st["area_m2"][i]
    bits = []
    if ctype == "other" and a >= 50_000:
        bits.append("mixed development cluster (graded ground, new roads and structures)")
    elif ctype == "road":
        bits.append("linear corridor shape (possible new road or track)")
    if a >= 100_000:
        bits.append(f"very large change footprint ({a / 10000:.1f} ha)")
    elif a >= 10_000:
        bits.append(f"large footprint ({a / 10000:.1f} ha)")
    else:
        bits.append(f"footprint {a:,.0f} m2")
    if parts["structure"][i] >= 0.6:
        bits.append(f"rough, high-contrast surface with very bright spots typical of new structures and roads "
                    f"(texture {st['tex2'][i]:.3f}, brightest 5% reflectance {st['vis2_p95'][i]:.2f})")
    elif parts["structure"][i] >= 0.35:
        bits.append(f"some new structure / graded-ground texture (texture {st['tex2'][i]:.3f})")
    else:
        bits.append("smooth surface (weak structure evidence)")
    if st["d_vis"][i] >= 0.06:
        bits.append(f"strong brightening (+{st['d_vis'][i]:.2f} visible reflectance)")
    if st["ndvi1"][i] >= 0.45:
        bits.append(f"replaced green or cropland surface (NDVI {st['ndvi1'][i]:.2f} -> {st['ndvi2'][i]:.2f})")
    elif st["ndvi1"][i] >= 0.30:
        bits.append(f"partly vegetated in 2023 (NDVI {st['ndvi1'][i]:.2f})")
    r = st["road_m"][i]
    if r <= C.ROAD_NEAR_M:
        bits.append("touches or is within 100 m of a drivable road")
    elif r <= C.ROAD_FAR_M:
        bits.append(f"{r:.0f} m from the nearest drivable road")
    return f"Rank {rank}: " + "; ".join(bits) + "."


def evidence_note(st, i, cav):
    s = (f"Sentinel-2 2023-08-17 -> 2025-08-16: NDVI {st['ndvi1'][i]:.2f}->{st['ndvi2'][i]:.2f}, "
         f"NDBI {st['ndbi1'][i]:+.2f}->{st['ndbi2'][i]:+.2f}, visible brightness {st['vis1'][i]:.3f}->{st['vis2'][i]:.3f}, "
         f"SWIR2/SWIR1 {st['swir_ratio2'][i]:.2f} in 2025 (mineral/built surface, not dry vegetation), "
         f"texture {st['tex1'][i]:.3f}->{st['tex2'][i]:.3f}.")
    if cav:
        s += " Caveat: " + "; ".join(cav) + "."
    s += " Physical change only; no legal status implied."
    return s
