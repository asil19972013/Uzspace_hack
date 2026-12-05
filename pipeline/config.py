"""All parameters of the Construction Change Review pipeline in one place.

Every threshold below was chosen from the 8 development points
(04_validation/dev_examples.gpkg) and from visual inspection of the two
Sentinel-2 images. The 26 validation points were NOT used to set any value;
they are read only once, by pipeline/validate.py, after the parameters were
frozen. See docs/METHOD.md for the reasoning behind each value.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# Default location of the unzipped official data pack (not committed to git).
DATA_DIR = ROOT / "data" / "uzspace_ch2_new_tashkent_pack"
OUT_DIR = ROOT / "outputs"
APP_DATA_DIR = ROOT / "app" / "data"

PERIOD_1 = "2023-08-17"
PERIOD_2 = "2025-08-16"
S2_T1 = "02_sentinel2/s2_20230817_10m_6band.tif"
S2_T2 = "02_sentinel2/s2_20250816_10m_6band.tif"
SCL_T1 = "02_sentinel2/s2_20230817_scl.tif"
SCL_T2 = "02_sentinel2/s2_20250816_scl.tif"
AOI = "01_aoi/pilot_boundary.gpkg"
ROADS = "03_context/osm_roads.gpkg"
DEV_POINTS = "04_validation/dev_examples.gpkg"
VAL_POINTS = "04_validation/validation_points.gpkg"

# Raster grid of the data pack (EPSG:32642, UTM 42N), from the pack README
CRS_EPSG = 32642
GRID_X0, GRID_Y0, RES = 528430.0, 4578910.0, 10.0
NODATA = 65535
SCALE = 10000.0
# Sentinel-2 SCL classes treated as invalid in either date:
# 0 no data, 1 saturated, 3 cloud shadow, 8/9 cloud, 10 thin cirrus, 11 snow
SCL_INVALID = (0, 1, 3, 8, 9, 10, 11)

# ---------------------------------------------------------------- pixel rule
# A pixel is a candidate construction-related change when ALL of these hold:
CHANGE_DNDVI_MIN = 0.10   # vegetation loss T1->T2 ...
CHANGE_DVIS_MIN = 0.04    # ... OR visible brightening T1->T2 (new roof, concrete, graded earth)
NDVI_T2_MAX = 0.25        # not vegetated in T2
SWIR_RATIO_T2_MIN = 0.80  # B12/B11 in T2: mineral / built surface. Dry crop stubble and
                          # harvested fields have strong cellulose absorption at 2.2 um
                          # (B12/B11 ~ 0.70); concrete, roofs and graded earth ~0.85-1.0
REDNESS_T2_MAX = 0.34     # (B04-B02)/(B04+B02): yellow harvested fields / steppe ~0.36-0.42,
                          # grey graded earth, concrete and roofs ~0.15-0.30
VIS_T2_MIN = 0.12         # mean B02-B04 reflectance: built and graded surfaces are bright
MNDWI_T2_MAX = 0.0        # exclude water

# ---------------------------------------------------------------- sites
CONNECTIVITY = 8          # 8-connected pixel groups (challenge rule)
MMU_M2 = 1000             # minimum mapping unit (default from the challenge, 10 pixels)
MERGE_DISTANCE_M = 0      # no buffer merge (challenge default)

# ---------------------------------------------------------------- ranking
ROAD_NEAR_M = 100         # "next to a road" for the priority reason
ROAD_FAR_M = 500          # road proximity score falls to 0 at this distance
AREA_SCORE_MAX_M2 = 1_000_000  # 100 ha and larger gets the full area score
PRIORITY_WEIGHTS = {      # sum = 1.0
    "area": 0.30,         # larger footprint -> more to inspect, bigger impact
    "structure": 0.40,    # new texture + very bright spots (roofs, concrete, roads); separates
                          # construction from smooth ploughed / bare fields (see docs/METHOD.md)
    "brightening": 0.10,  # visible brightening 2023 -> 2025
    "green_loss": 0.10,   # expansion into vegetated (agricultural / green buffer) land
    "road": 0.10,         # access road nearby -> typical of active development
}
TOP_N_REASONS = 9999      # write a site-specific priority_reason for every site
TOP_N_CHIPS = 60          # before/after image chips for the top of the queue

# ---------------------------------------------------------------- validation
MATCH_DISTANCE_M = 10.0   # point counts as flagged if inside or within 10 m of a site
