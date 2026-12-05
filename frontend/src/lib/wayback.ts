// Esri World Imagery Wayback: archived high-resolution imagery releases (display only).
// The service returns, for each tile, the latest imagery at or before the release, so the
// capture date is "on or before" the release date and can differ between tiles.

export const WAYBACK = {
  t1: { release: 64776, label: "release 2023-08-31" },
  t2: { release: 58924, label: "release 2025-09-25" },
} as const;

const TILE = 256;
const R = 156543.03392; // metres per pixel at zoom 0, equator

const url = (release: number, z: number, x: number, y: number) =>
  `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${release}/${z}/${y}/${x}`;

export interface Frame { z: number; x0: number; y0: number; E: number }
export interface TileSpec { key: string; src: string; left: number; top: number; size: number }

/** Web Mercator pixel frame (zoom z) of a square of extentM metres centred on lon/lat. */
export function frame(lon: number, lat: number, extentM: number, maxZoom = 18): Frame {
  const cos = Math.cos((lat * Math.PI) / 180);
  const z = Math.max(13, Math.min(maxZoom, Math.round(Math.log2((R * cos * TILE * 3) / extentM))));
  const [px, py] = project(lon, lat, z);
  const E = extentM / ((R * cos) / 2 ** z);
  return { z, x0: px - E / 2, y0: py - E / 2, E };
}

export function project(lon: number, lat: number, z: number): [number, number] {
  const n = 2 ** z * TILE;
  const latR = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(latR)) / Math.PI) / 2) * n];
}

/** Tiles covering the frame, positioned in percent of the square. */
export function tiles(release: number, f: Frame): TileSpec[] {
  const out: TileSpec[] = [];
  for (let ty = Math.floor(f.y0 / TILE); ty <= Math.floor((f.y0 + f.E) / TILE); ty++)
    for (let tx = Math.floor(f.x0 / TILE); tx <= Math.floor((f.x0 + f.E) / TILE); tx++)
      out.push({
        key: `${f.z}/${tx}/${ty}`, src: url(release, f.z, tx, ty),
        left: ((tx * TILE - f.x0) / f.E) * 100, top: ((ty * TILE - f.y0) / f.E) * 100, size: (TILE / f.E) * 100,
      });
  return out;
}

/** SVG path (0..100 viewBox) of a MultiPolygon in the frame. */
export function svgPath(geom: GeoJSON.MultiPolygon, f: Frame): string {
  return geom.coordinates
    .flatMap((poly) => poly.map((ring) => ring.map(([lon, lat], i) => {
      const [x, y] = project(lon, lat, f.z);
      return `${i ? "L" : "M"}${(((x - f.x0) / f.E) * 100).toFixed(2)},${(((y - f.y0) / f.E) * 100).toFixed(2)}`;
    }).join("") + "Z"))
    .join("");
}
