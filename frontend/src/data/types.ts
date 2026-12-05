export type ChangeType = "building_footprint" | "paved_surface" | "earthworks" | "road" | "other";
export type Confidence = "high" | "medium" | "uncertain";

/** One candidate site = one row of outputs/review_queue.csv (+ polygon). */
export interface Site {
  site_id: string;
  lat: number;
  lon: number;
  area_m2: number;
  period_1: string;
  period_2: string;
  priority_rank: number;
  priority_score: number;
  priority_reason: string;
  status: "requires_review";
  evidence_note: string;
  change_type: ChangeType;
  confidence: Confidence;
  sensors_used: string;
}

export type Category = "supported_detections" | "false_positives" | "missed_changes" | "correctly_unchanged" | "uncertain_cases";

export interface ValidationPoint {
  point_id: string;
  suggested_label: string;
  model_output: "requires_review" | "not_flagged";
  category: Category;
  site_id: string;
  distance_m: string;
  stratum: string;
  lon: number;
  lat: number;
}

export interface Meta {
  title: string;
  period_1: string;
  period_2: string;
  overlay_bounds: [number, number, number, number];
  chips_top_n: number;
  /** chip square per site: [lon, lat, extent_m] */
  chips?: Record<string, [number, number, number]>;
  aoi: GeoJSON.Polygon;
  summary: {
    sites: number;
    area_m2: number;
    area_ha: number;
    mmu_m2: number;
    validation: Record<Category, number>;
    by_type: Record<string, number>;
    by_confidence: Record<string, number>;
  };
}

export interface BaselineRow {
  method: string;
  sites: number;
  area_ha: number;
  supported_detections: number;
  false_positives: number;
  missed_changes: number;
  correctly_unchanged: number;
  uncertain_cases: number;
}

export interface Dataset {
  meta: Meta;
  sites: Site[];
  geo: GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, Site>;
  points: ValidationPoint[];
  baseline: BaselineRow[];
}
