# Method: change detection, sites and review priority

All steps are implemented in `pipeline/` and run with `python -m pipeline.run`.
All parameters are listed in `pipeline/config.py` and written to `outputs/parameters.json` on every run.

## 1. Input

| Item | Value |
|---|---|
| Area | `01_aoi/pilot_boundary.gpkg`, 527.0 km², New Tashkent / Yangi Toshkent |
| Period 1 | Sentinel-2B L2A `S2B_MSIL2A_20230817T061639_R034_T42TWL`, 2023-08-17 |
| Period 2 | Sentinel-2B L2A `S2B_MSIL2A_20250816T061629_R034_T42TWL`, 2025-08-16 |
| Grid | 2359 × 2234 pixels, 10 m, EPSG:32642 (UTM 42N) |
| Bands | B02, B03, B04, B08, B11, B12 (B11/B12 resampled to 10 m in the pack) |

Reflectance = DN / 10000. NoData (65535) and invalid SCL classes (0, 1, 3, 8, 9, 10, 11) are masked
in both dates. Normalised differences are guarded against division by zero.

## 2. Indices

| Index | Formula | Used for |
|---|---|---|
| NDVI | (B08 − B04) / (B08 + B04) | vegetation loss, "not vegetated in 2025" |
| NDBI | (B11 − B08) / (B11 + B08) | built-up context, evidence notes |
| BSI | ((B11 + B04) − (B08 + B02)) / ((B11 + B04) + (B08 + B02)) | bare soil, change type |
| MNDWI | (B03 − B11) / (B03 + B11) | water mask |
| Visible brightness | (B02 + B03 + B04) / 3 | new roofs, concrete and graded earth are brighter |
| Redness | (B04 − B02) / (B04 + B02) | yellow harvested fields and steppe vs grey built or graded surfaces |
| SWIR ratio | B12 / B11 | dry plant material (stubble, straw) absorbs at 2.2 µm; mineral and built surfaces do not |

## 3. Pixel rule

A pixel inside the pilot boundary is a candidate when **all** of these hold:

1. **It changed.** NDVI dropped by ≥ 0.10, **or** visible brightness rose by ≥ 0.04.
2. **It is not vegetated in 2025.** NDVI₂₀₂₅ ≤ 0.25.
3. **It has a mineral or built surface in 2025, not dry vegetation.** B12/B11 ≥ 0.80.
4. **It is not yellow field or steppe.** Redness₂₀₂₅ ≤ 0.34.
5. **It is bright enough.** Visible₂₀₂₅ ≥ 0.12.
6. **It is not water.** MNDWI₂₀₂₅ < 0.

### Why these thresholds

The values come from the 8 development points and from visually comparing sample areas in the 2025 image. The validation points were not used.

| Area (2025, candidate pixels) | Redness | B12/B11 | Visible |
|---|---|---|---|
| New Tashkent construction zone | 0.22–0.29 | 0.88–0.99 | 0.17–0.21 |
| Harvested fields (south-west) | 0.37–0.42 | 0.68–0.72 | 0.21–0.25 |
| Dry rain-fed hills (south-east) | 0.34–0.38 | 0.70–0.73 | 0.20–0.27 |

The B12/B11 ratio and redness separate graded or built ground from dry crops much better than NDBI.
Ploughed dry soil also has a high NDBI.

**On the 8 development points:**
- DEV-02 and DEV-04 (construction) are detected.
- DEV-05, DEV-06 and DEV-07 (unchanged) are not flagged.
- DEV-08 (uncertain) is flagged.
- DEV-01 (a building cluster where the point pixel is still partly green, NDVI 0.51) and DEV-03 (bright strips in hilly farmland) are missed.

We accepted these two misses rather than loosening the rule, because loosening it brought back large numbers of harvested fields.

## 4. Sites

- **Grouping:** contiguous candidate pixels are grouped with 8-connectivity.
- **Minimum mapping unit:** groups smaller than 1,000 m² (10 pixels, the challenge default) are removed. No buffer merge is applied.
- **Polygons:** each group becomes one site, written as an exact pixel-edge polygon in EPSG:32642. Site area equals pixel count × 100 m², and a test checks that polygon area equals pixel area.
- **Representative point:** `lat`/`lon` is the centre of the site's most interior pixel, so it is always inside the polygon (also tested).

## 5. Review priority (0–100)

Ranking orders sites for officers. It does not change which sites are flagged.

| Factor | Weight | Score |
|---|---|---|
| Area | 0.30 | log scale from 1,000 m² (0) to 100 ha (1) |
| Structure | 0.40 | mean of (a) 2025 surface texture (local 3×3 standard deviation of visible brightness, scaled 0.006–0.016) and (b) brightest 5% of site reflectance (scaled 0.17–0.28) |
| Brightening | 0.10 | visible brightness gain, 0–0.12 |
| Green loss | 0.10 | mean 2023 NDVI, 0.2–0.6 (expansion into crop or green land) |
| Road access | 0.10 | 1 next to a drivable OSM road, falling to 0 at 500 m (OSM is context only) |

A first version ranked by NDBI. That put smooth, freshly ploughed fields at the top of the queue, which we found by looking at the image chips of the top 24 sites. Construction sites have roads, roofs and spoil heaps (rough texture, very bright spots), while ploughed fields are smooth. The structure factor replaced NDBI and the top of the queue now shows development clusters, warehouses, sports venues, road corridors and the airport apron. This change affects ranking only, not detection, so the validation counts are the same.

### Text fields and labels

- **`priority_reason`**
  - Written for every site from that site's own numbers.
  - Covers footprint, structure evidence, brightening, land replaced and road distance.
- **`evidence_note`**
  - States the 2023 → 2025 values of NDVI, NDBI, brightness, the 2025 SWIR ratio and texture.
  - Adds caveats where they apply:
    - smooth surface: may be a ploughed field;
    - wet in 2023: river or canal bank;
    - weak change;
    - near the pixel limit;
    - possible demolition or regrading;
    - possible resurfacing of an existing road.
  - Always ends with "Physical change only; no legal status implied."
- **`change_type`**
  - `road`: linear shape.
  - `earthworks`: large and bare.
  - `other`: large mixed clusters.
  - `building_footprint`: bright and high NDBI.
  - `paved_surface`: very bright.
- **`confidence`**
  - `high`: strong structure evidence, area ≥ 5,000 m² and no caveat.
  - `uncertain`: a caveat and weak structure evidence.
  - `medium`: everything else.

## 6. Known false-positive sources

| Source | Why it passes | How it is handled |
|---|---|---|
| Freshly ploughed fields (grey-brown, smooth) | bare mineral soil, B12/B11 high | low texture → low priority and an "uncertain" caveat |
| Riverbed gravel bars (Chirchiq) | bright mineral surface that changes with the river | "wet or riverbed" caveat from 2023 MNDWI |
| Demolition, regrading | brighter bare ground | caveat in `evidence_note`: "possible demolition or regrading, not necessarily a new build" (rough built-looking surface in 2023 that became smoother) |
| Minor resurfacing of existing roads | fresh asphalt or gravel is brighter | an existing road was already non-vegetated in 2023, so most resurfacing fails the "changed" test (NDVI loss ≥ 0.10 or brightening ≥ 0.04). Thin strips that pass get the caveat "may be resurfacing of an existing road or track". Thin roads under 10 m wide are below the MMU. |
| Pixels at field edges | mixed pixels | MMU of 1,000 m² |

Seasonal effects are reduced because both images are from mid-August.
Shadows are not an issue because both scenes are cloud-free and have the same sun geometry (same orbit R034, same time of day).

## 7. What is deliberately not used

- **OSM buildings.** Peri-urban footprints are incomplete and undated, so "not in OSM" is never treated as evidence.
- **Approval or permit records.** None are supplied. No synthetic approval data is used in this submission.
- **Sentinel-1.** Optional. The validation file contains an S1 column, but we did not use it.
