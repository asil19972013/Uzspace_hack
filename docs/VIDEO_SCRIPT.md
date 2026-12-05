# Stage 1 video script (≤ 3 min) and 60-second live demo path

Open the map with `python -m http.server 8000` from the repository root, then go to `http://localhost:8000/app/`.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:20 | Title of the map, summary panel | "Construction Change Review Queue for the New Tashkent pilot area, 527 km². We compare two cloud-free, same-season Copernicus Sentinel-2 images: 17 August 2023 and 16 August 2025." |
| 0:20–0:50 | Imagery switch: 2023 → 2025, then the blend slider over the central area | "Here the new city is clearly visible: fields in 2023, a graded road grid and buildings in 2025." |
| 0:50–1:20 | Candidate sites layer, summary: 4,444 sites, 4,115.63 ha, MMU 1,000 m² | "Pixels are flagged when they lose vegetation or brighten AND look like a mineral or built surface in 2025. They are grouped 8-connected, and everything under 1,000 m² is removed. Areas are computed in UTM 42N." |
| 1:20–1:50 | A harvested field in 2025 that is *not* flagged, then a low-ranked ploughed field with the "uncertain" caveat | "Agriculture is the main false-positive source. Harvested stubble absorbs at 2.2 µm, so the B12/B11 ratio is low, and it is yellow. Both tests reject it. Freshly ploughed fields can still pass, but they are smooth, so our texture-based priority ranks them low and marks them uncertain." |
| 1:50–2:25 | Click #1 CHG-0001 in the queue: card with area, reason, evidence, before/after chips, `requires_review` | "The top review site is a 584-hectare mixed development cluster next to a main road, with new texture and very bright structures. Every site has the status requires_review. This is physical change only; it is not a legal finding." |
| 2:25–2:55 | Sample-check panel and validation points on the map | "On the 26 validation points we get 3 supported detections, 1 false positive, 7 missed changes, 9 correctly unchanged and 6 uncertain. Most misses are early earthworks that look like harvested fields. We froze parameters before validation and also report a simple NDVI baseline for comparison. These labels are image-based, so this is not an area-wide accuracy estimate." |
| 2:55–3:00 | GitHub repository, `outputs/` | "All outputs and code are in the repository." |

## 60-second live demo (Stage 2)

1. Map loads with the summary (5 s).
2. Click CHG-0001: before/after chips, reason, `requires_review` (20 s).
3. Switch imagery to 2023 and back (10 s).
4. Filter confidence = high and show the queue (10 s).
5. Click a validation point and show the sample-check table (15 s).
