import { useQuery } from "@tanstack/react-query";
import type { BaselineRow, Dataset, Meta, Site, ValidationPoint } from "./types";

/** Repository root as seen from the built dashboard (served at /dashboard/). */
export const ROOT = import.meta.env.DEV ? "/" : "../";
export const DATA = `${ROOT}app/data/`;
export const OUTPUTS = `${ROOT}outputs/`;

export const chipUrl = (id: string, year: "2023" | "2025") => `${DATA}chips/${id}_${year}.png`;
export const overlayUrl = (year: "2023" | "2025") => `${DATA}s2_${year === "2023" ? "2023-08-17" : "2025-08-16"}.jpg`;

/** Minimal RFC 4180 CSV parser (quoted fields, commas and quotes inside quotes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

async function get<T>(url: string, kind: "json" | "text" = "json"): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return (kind === "json" ? r.json() : r.text()) as Promise<T>;
}

async function loadAll(): Promise<Dataset> {
  const [meta, geo, pts, baseCsv] = await Promise.all([
    get<Meta>(`${DATA}meta.json`),
    get<GeoJSON.FeatureCollection<GeoJSON.MultiPolygon, Site>>(`${OUTPUTS}review_queue.geojson`),
    get<GeoJSON.FeatureCollection<GeoJSON.Point, ValidationPoint>>(`${DATA}validation_points.geojson`),
    get<string>(`${OUTPUTS}baseline_comparison.csv`, "text").catch(() => ""),
  ]);
  const sites = geo.features.map((f) => f.properties).sort((a, b) => a.priority_rank - b.priority_rank);
  const points = pts.features.map((f) => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
  const baseline = (baseCsv ? parseCsv(baseCsv) : []).map((r) => {
    const o: Record<string, string | number> = { ...r };
    for (const k of Object.keys(r)) if (k !== "method") o[k] = Number(r[k]);
    return o as unknown as BaselineRow;
  });
  return { meta, sites, geo, points, baseline };
}

export const useDataset = () => useQuery({ queryKey: ["dataset"], queryFn: loadAll, staleTime: Infinity, retry: 1 });
