# Sample check: 26 validation points

Files: `outputs/validation_results.csv` (one row per point), `outputs/summary_metrics.csv`,
`docs/validation_contact_sheet.png`.

**How the check was run**
- The detection parameters were frozen on the 8 development points before the validation file was opened.
- The check was then run once.
- No parameter was changed after seeing the results.

**Site IDs.** IDs follow the review-priority rank, so they refer to the current run (`outputs/validation_results.csv` lists the matched site for every point).

**Matching rule.** A point counts as flagged (`requires_review`) if it lies inside a candidate site polygon in
`outputs/candidate_sites.gpkg`, or within 10 m of one. Otherwise it is "not flagged".

## Results

| Category | Reference | Model / queue | Count | Points and notes |
|---|---|---|---|---|
| Supported detections | construction_change | requires_review | **3** | VAL-01 (CHG-0194, graded ground with new structures), VAL-03 (CHG-0151), VAL-05 (inside CHG-0001, the New Tashkent development cluster) |
| False positives | unchanged | requires_review | **1** | VAL-14: 5 m from the edge of CHG-0001; a field strip inside the large development cluster |
| Missed changes | construction_change | not flagged | **7** | VAL-02, 04, 06, 07, 08, 09, 10 (see below) |
| Correctly unchanged | unchanged | not flagged | **9** | VAL-11, 12, 13, 15, 16, 17, 18, 19, 20 |
| Uncertain cases | uncertain | any | **6** | VAL-21 and VAL-25 not flagged; VAL-22, 23, 24, 26 flagged (CHG-3746, CHG-4230, CHG-1290, CHG-1970) |
| **Total** | | | **26** | |

![contact sheet](validation_contact_sheet.png)

## Error analysis

**VAL-07, VAL-09 and VAL-10 (earthworks, missed).**
- In 2023 these were green fields. In 2025 they are uniform tan, bright ground.
- They fail the B12/B11 test (0.68, 0.74, 0.77 against the 0.80 minimum). VAL-07 and VAL-09 also fail the redness test (0.42, 0.38).
- On spectra alone they look like harvested fields, and this is the filter we added to keep harvested fields out of the queue.
- It is the main trade-off of our rule: early-stage earthworks on former farmland look like harvest.
- On the 10 m true-colour image they are also hard to tell apart from harvested fields.

**VAL-08 (earthworks, missed).**
- The nearest candidate site is 15.8 m away, just outside the 10 m matching radius.
- The point sits in a field next to a detected corridor.

**VAL-02 (building, missed).**
- The pixel did change (NDVI −0.27).
- Its 2025 surface still has a dry-vegetation signature: B12/B11 is 0.72 and redness is 0.35.
- The building is mixed with dry ground inside one 10 m pixel. Sentinel-1 double-bounce from walls would help here.

**VAL-04 (building, missed).**
- Small structures inside an existing village, near what 10 m pixels can resolve.
- Garden vegetation keeps NDVI at 0.27, above the 0.25 limit, and B12/B11 is 0.69.

**VAL-06 (building, missed).**
- The surface stays partly vegetated in 2025 (NDVI 0.47), so it fails the "not vegetated" test.

**VAL-14 (false positive).**
- The point lies 5 m from the edge of the 584 ha cluster CHG-0001.
- A single connected group this large inevitably absorbs some unchanged strips. A per-parcel split would reduce this.

## Baseline comparison

`python -m pipeline.baseline` → `outputs/baseline_comparison.csv`.

The baseline is a textbook vegetation-loss rule, fixed in advance: ΔNDVI ≤ −0.15 and NDVI₂₀₂₅ ≤ 0.30, with the same MMU and the same matching rule.

| Method | Sites | Area (ha) | Supported | False pos. | Missed | Correct unch. | Uncertain |
|---|---|---|---|---|---|---|---|
| NDVI-loss baseline | 4,320 | 5,839.8 | 8 | 0 | 2 | 10 | 6 |
| **Our rule (submitted)** | 4,444 | 4,115.6 | 3 | 1 | 7 | 9 | 6 |

The baseline agrees better with the reference labels. We report this as it is:

- **Reference labels.** They were derived from the same Sentinel-2 pair using ΔNDVI and Δbrightness (see the `s2_delta_*` columns in the validation file). A ΔNDVI rule therefore agrees with them partly by construction.
- **Area flagged.** The baseline flags 42% more area (5,840 vs 4,116 ha). Visual inspection shows much of that extra area is harvested fields: every green-to-yellow field passes an NDVI-loss rule.
- **Why we did not switch.** Switching our submitted method after seeing these numbers would be tuning on the validation set, which the challenge rules forbid. We kept the method that was frozen before validation.
- **Next iteration.** Combine both: NDVI loss with a structure/texture test instead of the redness filter. It must then be evaluated on new, independent labels.

## Limitations

- **Image-based reference labels.** The labels come from the same Sentinel-2 pair, with a Sentinel-1A RTC QA check. This check measures agreement with them. It is not field-verified ground truth.
- **Small sample.** 26 points (10 change, 10 unchanged, 6 uncertain) describe this sample only. They are **not** an area-wide accuracy estimate and say nothing about how much unpermitted construction exists.
- **10 m resolution.** Single small buildings (under about 200 m²) and changes inside existing villages are below the sensor's practical limit.
- **No legal status.** Every flagged site has status `requires_review`. A detected change, or the lack of an approval record, does not establish that a site is illegal or unpermitted.
