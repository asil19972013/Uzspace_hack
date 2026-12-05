# Construction Change Review Queue — New Tashkent

**Uzspace Hackathon 2026 · Challenge 2: Illegal Construction Monitoring — Monitoring Potentially Unpermitted Construction**
**Team:** Potential

This project compares two same-season Copernicus Sentinel-2 images of the New Tashkent (Yangi Toshkent) pilot area, from 17 August 2023 and 16 August 2025. It finds substantial construction-related physical changes and ranks them in a queue for a planning or cadastral officer to review.

Every flagged site has the status `requires_review`. Satellite imagery shows physical change only; it does not show whether a site has legal approval.

| | |
|---|---|
| Candidate change sites | **4,444** (MMU 1,000 m², 8-connected, inside the pilot boundary) |
| Total candidate area | **41,156,300 m² = 4,115.63 ha** (EPSG:32642) |
| Sample check on 26 points | 3 supported · 1 false positive · 7 missed · 9 correctly unchanged · 6 uncertain (details and limitations in [docs/VALIDATION.md](docs/VALIDATION.md)) |
| Review dashboard | `python -m http.server 8000` → http://localhost:8000/dashboard/ |
| Top-ranked site | CHG-0001, 583.7 ha mixed development cluster (graded ground, new road grid and structures) |

![overview](docs/overview.jpg)

---

## Team

| Name | Role |
|---|---|
| Asliddin Xazratqulov | Team lead: problem framing, review-priority logic, validation and error analysis, presentation and video |
| Saidazizxon Saydinabiyev | Remote sensing and GIS pipeline, outputs, web review map |

---

## Required outputs (`outputs/`)

| File | Contents |
|---|---|
| `summary_metrics.csv` | Site count, total area in m² and ha, and the 5 sample-check counts (same format as `05_templates/summary_metrics_template.csv`) |
| `review_queue.csv` | **All** 4,444 post-MMU sites. Template columns: `site_id, lat, lon, area_m2, period_1, period_2, priority_rank, priority_reason, status, evidence_note`. Optional columns: `change_type, confidence, sensors_used, priority_score`. `lat`/`lon` is a WGS 84 point that lies inside the polygon. |
| `review_queue.geojson` | The same queue with site polygons in WGS 84 |
| `candidate_sites.gpkg` | All 4,444 site polygons in **EPSG:32642**, layer `candidate_sites`, with the same `site_id` values as the queue |
| `validation_results.csv` | 26 rows: `point_id, suggested_label, model_output, category`, plus matched site and distance |
| `dev_check.csv` | Results on the 8 development points used for tuning |
| `baseline_comparison.csv` | NDVI-loss baseline vs our rule on the same 26 points |
| `parameters.json` | Every parameter used in the run |

## How it works

All the code is in `pipeline/`. The full reasoning is in [docs/METHOD.md](docs/METHOD.md).

1. **Load.** Both Sentinel-2 L2A periods (6 bands, 10 m, EPSG:32642). Reflectance = DN / 10000. NoData (65535) and invalid SCL classes are masked, and band ratios are guarded against division by zero.
2. **Pixel rule.** A pixel is a candidate when:
   - it changed: NDVI drop ≥ 0.10, or visible brightening ≥ 0.04;
   - it is not vegetated in 2025: NDVI ≤ 0.25;
   - it shows a mineral or built surface rather than dry vegetation: B12/B11 ≥ 0.80;
   - it is not a yellow harvested field or steppe: (B04 − B02)/(B04 + B02) ≤ 0.34;
   - it is bright: visible ≥ 0.12;
   - it is not water: MNDWI < 0.
3. **Sites.** Candidate pixels are grouped with 8-connectivity. Groups under 1,000 m² are removed (MMU). Each remaining group becomes one site with an exact pixel-edge polygon, so its area is pixel count × 100 m².
4. **Review priority (0–100).**
   - Area: 0.30.
   - Structure evidence: 0.40. Uses new surface texture and very bright spots such as roofs, concrete and roads. Smooth ploughed fields score low.
   - Brightening: 0.10.
   - Loss of green or crop land: 0.10.
   - Proximity to a drivable OSM road: 0.10.

   Every site gets a site-specific `priority_reason` and an `evidence_note` with its own measured values and caveats.
5. **Checks.** Run on the 8 development points (for tuning) and, once, on the 26 validation points. A point counts as flagged if it is inside a site polygon or within 10 m of one.

**How the parameters were chosen.**
- Thresholds were set from the 8 development points (`04_validation/dev_examples.gpkg`) and by visually comparing construction areas, harvested fields and dry hills in the 2025 image.
- The 26 validation points were not used for tuning. They were opened only after the parameters were frozen.
- The ranking was later changed from NDBI to texture. Ranking does not affect which sites are flagged, so the validation counts are unchanged. See [docs/METHOD.md](docs/METHOD.md) §5.

**MMU and CRS.**
- The challenge default MMU of 1,000 m² (10 pixels) is used, with no buffer merge.
- All areas are computed on the EPSG:32642 grid. `lat`/`lon` in the queue are converted to EPSG:4326.

## Data sources

| Source | Use | License |
|---|---|---|
| Copernicus Sentinel-2B L2A, 2023-08-17 and 2025-08-16, tile 42TWL, orbit R034 (official challenge data pack) | change detection, imagery in the map | Copernicus open data policy: *Contains modified Copernicus Sentinel data [2023, 2025]* |
| Pilot boundary `01_aoi/pilot_boundary.gpkg` (data pack) | area of interest, 527.0 km² | challenge data |
| OpenStreetMap roads `03_context/osm_roads.gpkg` (data pack) | road-proximity factor in the ranking (context only) | © OpenStreetMap contributors, ODbL |
| Development and validation points `04_validation/` (data pack) | tuning (8 points) and sample check (26 points) | challenge data |
| OpenStreetMap tiles | basemap in the web map | © OpenStreetMap contributors |
| Esri World Imagery and World Imagery Wayback (releases 2023-08-31, 2025-09-25) | high-resolution basemap and the "High-res" context view in the site panel, **display only**: the capture date is on or before the release date, so it is context, not change evidence | Esri terms of use |

OSM building footprints are **not** used. "Not in OSM" is never treated as evidence of new or unpermitted construction. No approval or permit records are used, real or synthetic.

## Installation and reproduction

You need Python 3.10+. No GDAL is needed: GeoTIFF and GeoPackage reading and writing and the UTM conversion are done in `pipeline/geo.py` with numpy.

```bash
git clone https://github.com/asil19972013/Uzspace_hack.git
cd Uzspace_hack
python -m pip install -r requirements.txt
```

**Data pack (not committed to git).**
1. Download `uzspace_ch2_new_tashkent_pack.zip` (~97 MB) from the *Challenge 2 Local Data Pack* Google Drive folder, which is also distributed through hackathon.uzspace.uz.
2. Unzip it into `data/` so that this path exists:

```
data/uzspace_ch2_new_tashkent_pack/02_sentinel2/s2_20230817_10m_6band.tif
```

`data/` and `*.zip` are listed in `.gitignore`.

**Run.** Each command takes about 15 seconds on a laptop.

```bash
python -m pipeline.run          # -> outputs/*, app/data/*, docs/*.png|jpg
python -m pipeline.baseline     # -> outputs/baseline_comparison.csv
python -m pytest -q pipeline/tests   # unit tests + checks on the outputs/ contract
```

To use a data pack stored somewhere else, run `python -m pipeline.run --data /path/to/uzspace_ch2_new_tashkent_pack`.
If you have `make`: `make setup`, `make all`, `make serve`.

## Review dashboard (`dashboard/`)

The main interface is a React + MapLibre dashboard, already built into `dashboard/`. Serve the repository root and open it:

```bash
python -m http.server 8000      # from the repository root
# open http://localhost:8000/dashboard/
```

- **Monitoring:**
  - left: the review queue for all 4,444 sites, with search, filters by change type and confidence, a priority/area sort and CSV export;
  - centre: a satellite map showing the Sentinel-2 2023 / 2025 images (switch or blend), site polygons coloured by priority tier, the 26 sample-check points and the pilot boundary;
  - right: overview KPIs and the priority targets, or, for the selected site, a before/after slider, area, location, periods, priority reason, evidence and the `requires_review` status;
  - bottom: a filmstrip of the top 20 sites.
- **Statistics:** sites and area by change type, size classes, priority score distribution and the top-20 table.
- **Sample check:** the 5-category table summing to 26, per-point results with notes, the baseline comparison, a contact sheet and limitations.
- **Method:** pixel rule, site definition, priority weights and guardrails.

Deep links work: `#/monitor/CHG-0001`. Esri and OSM basemaps and the web fonts need internet. The pipeline data is local.

**Rebuilding the dashboard** (only needed after changing `frontend/src`). You need Node 18+:

```bash
cd frontend
npm ci
npm run dev       # live dev server: http://localhost:5173 (reads ../outputs and ../app/data)
npm run build     # type-check + production build into ../dashboard
```

`frontend/build-static.mjs` is a fallback build with esbuild and the Tailwind CLI, for machines where Vite's native binary is unavailable.

The visual style (colours, glass panels, logo, MapLibre setup) comes from our earlier SiteSentinel prototype. Concepts that conflict with this challenge were removed: risk and permit scores, "confirmed" statuses, restricted-zone and district layers, and simulated activity.

**Lightweight map (`app/`).** A single-file Leaflet viewer of the same results, with no build step, at `http://localhost:8000/app/`.

## Repository structure

```
pipeline/      detection, sites, ranking, validation, exports (python -m pipeline.run)
  geo.py       GeoPackage/WKB I/O, UTM 42N <-> WGS 84, rasterising and pixel-edge vectorising
  tests/       unit tests and output-contract tests
outputs/       required challenge outputs (committed)
frontend/      React + TypeScript + MapLibre source of the review dashboard
dashboard/     built dashboard (static files, open /dashboard/)
app/           lightweight Leaflet viewer; app/data/ holds generated imagery overlays, chips and JSON used by both
docs/          METHOD.md, VALIDATION.md, VIDEO_SCRIPT.md, figures
```

## Limitations

- **Resolution.** Sentinel-2 has 10 m pixels. Small single buildings, and changes inside existing villages, are often missed.
- **Earthworks on former farmland.** Tan, smooth earthworks look like harvested fields. Our filter against harvested fields also rejects some of them (VAL-07, VAL-09, VAL-10). A plain NDVI-loss baseline agrees better with the 26 reference labels but flags 42% more area. See [docs/VALIDATION.md](docs/VALIDATION.md).
- **Ploughed fields and riverbeds.** Some still pass the rule. They are ranked low and get an `uncertain` caveat.
- **Very large connected sites.** These can absorb unchanged strips, as with CHG-0001 and VAL-14.
- **Reference labels.** The validation labels are image-based, from the same Sentinel-2 pair. The 26-point check is agreement with those labels on a small sample. It is not field truth or an area-wide accuracy estimate.
- **Legal status.** None is implied. Every site is `requires_review` only.

## Use of AI tools

We used Claude (Anthropic) as an AI coding assistant during the hackathon. Significant AI-assisted components:

- Most of the Python code in `pipeline/`. This includes the dependency-free GeoPackage and UTM helpers in `geo.py`, the change rule implementation, ranking, exports and tests.
- The review dashboard (`frontend/`, restyled from our earlier prototype's design) and the Leaflet viewer (`app/index.html`).
- First drafts of this README and of `docs/METHOD.md`, `docs/VALIDATION.md` and `docs/VIDEO_SCRIPT.md`.

The team chose the challenge, obtained the data pack and set the requirements from the challenge book.

<!-- TEAM: before submitting, describe here, in your own words, the decisions each of you made and the parts you can explain in Q&A. -->

The detection parameters, the decision not to retune after the validation run, and the error analysis are documented so that each step can be checked and explained.
