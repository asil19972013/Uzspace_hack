import maplibregl, { type GeoJSONSource, type LngLatBoundsLike, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Dataset } from "@/data/types";
import { overlayUrl } from "@/data/load";
import { CAT, TIER_HEX } from "@/lib/format";

export type Basemap = "satellite" | "streets" | "dark";
export type Imagery = "none" | "2023" | "2025" | "blend";

export interface MapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  home: () => void;
}

interface Props {
  data: Dataset;
  visibleIds: Set<string>;
  selected: string | null;
  hovered: string | null;
  onSelect: (id: string | null) => void;
  onHover: (id: string | null) => void;
  basemap: Basemap;
  imagery: Imagery;
  blend: number; // 0 = 2023, 1 = 2025
  showSites: boolean;
  showPoints: boolean;
  padding: { top: number; left: number; right: number; bottom: number };
}

const GLYPHS = "https://fonts.openmaptiles.org/{fontstack}/{range}.pbf";

function baseStyle(): StyleSpecification {
  return {
    version: 8,
    glyphs: GLYPHS,
    sources: {
      sat: {
        type: "raster",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256, maxzoom: 19, attribution: "Basemap imagery © Esri, Maxar, Earthstar Geographics",
      },
      osm: {
        type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#070B14" } },
      { id: "base-sat", type: "raster", source: "sat", paint: { "raster-saturation": -0.15 } },
      { id: "base-streets", type: "raster", source: "osm", layout: { visibility: "none" }, paint: { "raster-saturation": -0.3 } },
      {
        id: "base-dark", type: "raster", source: "osm", layout: { visibility: "none" },
        paint: { "raster-brightness-min": 0.92, "raster-brightness-max": 0.06, "raster-saturation": -0.85, "raster-hue-rotate": 200 },
      },
    ],
  };
}

const tierColor: maplibregl.ExpressionSpecification = [
  "case", ["<=", ["get", "priority_rank"], 20], TIER_HEX.top, ["<=", ["get", "priority_rank"], 100], TIER_HEX.next, TIER_HEX.rest,
];

export const MapView = forwardRef<MapHandle, Props>(function MapView(p, ref) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const ready = useRef(false);
  const latest = useRef(p);
  latest.current = p;
  const [w, s, e, n] = p.data.meta.overlay_bounds;
  const home: LngLatBoundsLike = [[w, s], [e, n]];

  useImperativeHandle(ref, () => ({
    zoomIn: () => map.current?.zoomIn(),
    zoomOut: () => map.current?.zoomOut(),
    home: () => map.current?.fitBounds(home, { padding: latest.current.padding, duration: 900 }),
  }));

  // create once
  useEffect(() => {
    if (!el.current) return;
    const m = new maplibregl.Map({
      container: el.current, style: baseStyle(), bounds: home, fitBoundsOptions: { padding: p.padding },
      attributionControl: { compact: true, customAttribution: "Contains modified Copernicus Sentinel data [2023, 2025]" },
      maxPitch: 0, dragRotate: false,
    });
    m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
    map.current = m;
    m.on("load", () => {
      const coords: [[number, number], [number, number], [number, number], [number, number]] = [[w, n], [e, n], [e, s], [w, s]];
      m.addSource("s2-2023", { type: "image", url: overlayUrl("2023"), coordinates: coords });
      m.addSource("s2-2025", { type: "image", url: overlayUrl("2025"), coordinates: coords });
      m.addLayer({ id: "s2-2023", type: "raster", source: "s2-2023", paint: { "raster-fade-duration": 0, "raster-resampling": "nearest" } });
      m.addLayer({ id: "s2-2025", type: "raster", source: "s2-2025", paint: { "raster-fade-duration": 0, "raster-resampling": "nearest" } });
      m.addSource("aoi", { type: "geojson", data: { type: "Feature", properties: {}, geometry: p.data.meta.aoi } });
      m.addLayer({ id: "aoi", type: "line", source: "aoi", paint: { "line-color": "#22d3ee", "line-width": 2, "line-dasharray": [3, 2] } });
      m.addSource("sites", { type: "geojson", data: p.data.geo, promoteId: "site_id" });
      m.addLayer({
        id: "sites-fill", type: "fill", source: "sites",
        paint: {
          "fill-color": tierColor,
          "fill-opacity": ["case", ["boolean", ["feature-state", "sel"], false], 0.45, ["boolean", ["feature-state", "hov"], false], 0.4, 0.22],
        },
      });
      m.addLayer({
        id: "sites-line", type: "line", source: "sites",
        paint: {
          "line-color": ["case", ["boolean", ["feature-state", "sel"], false], "#ffffff", tierColor],
          "line-width": ["case", ["boolean", ["feature-state", "sel"], false], 3, ["<=", ["get", "priority_rank"], 20], 2, 1],
        },
      });
      const top = p.data.sites.slice(0, 20).map((x) => ({
        type: "Feature" as const, properties: { site_id: x.site_id, rank: x.priority_rank },
        geometry: { type: "Point" as const, coordinates: [x.lon, x.lat] },
      }));
      m.addSource("top", { type: "geojson", data: { type: "FeatureCollection", features: top } });
      m.addLayer({
        id: "top-halo", type: "circle", source: "top",
        paint: { "circle-radius": 15, "circle-color": TIER_HEX.top, "circle-opacity": 0.28, "circle-stroke-color": TIER_HEX.top, "circle-stroke-width": 1.2 },
      });
      m.addLayer({
        id: "top-label", type: "symbol", source: "top",
        layout: { "text-field": ["to-string", ["get", "rank"]], "text-font": ["Open Sans Semibold"], "text-size": 12, "text-allow-overlap": true },
        paint: { "text-color": "#fff", "text-halo-color": "#7f1d1d", "text-halo-width": 1 },
      });
      const pts = p.data.points.map((v) => ({
        type: "Feature" as const, properties: { ...v, color: CAT[v.category].hex },
        geometry: { type: "Point" as const, coordinates: [v.lon, v.lat] },
      }));
      m.addSource("points", { type: "geojson", data: { type: "FeatureCollection", features: pts } });
      m.addLayer({
        id: "points", type: "circle", source: "points",
        paint: { "circle-radius": 6, "circle-color": ["get", "color"], "circle-stroke-color": "#04070d", "circle-stroke-width": 1.8 },
      });

      const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
      m.on("mousemove", "sites-fill", (ev) => {
        m.getCanvas().style.cursor = "pointer";
        const id = ev.features?.[0]?.properties?.site_id as string | undefined;
        if (id && id !== latest.current.hovered) latest.current.onHover(id);
      });
      m.on("mouseleave", "sites-fill", () => {
        m.getCanvas().style.cursor = "";
        latest.current.onHover(null);
      });
      m.on("click", (ev) => {
        const f = m.queryRenderedFeatures(ev.point, { layers: ["sites-fill", "top-halo"] })[0];
        latest.current.onSelect((f?.properties?.site_id as string | undefined) ?? null);
      });
      m.on("mouseenter", "points", (ev) => {
        const q = ev.features?.[0]?.properties as Record<string, string> | undefined;
        if (!q) return;
        m.getCanvas().style.cursor = "help";
        const cat = CAT[q.category as keyof typeof CAT];
        popup
          .setLngLat(ev.lngLat)
          .setHTML(
            `<div style="font:12px Inter,sans-serif;line-height:1.45"><b>${q.point_id}</b> · sample check<br/>` +
              `reference: ${q.suggested_label}<br/>queue: ${q.model_output}${q.site_id ? ` (${q.site_id})` : ""}<br/>` +
              `<span style="color:${cat.hex};font-weight:600">${cat.label}</span></div>`,
          )
          .addTo(m);
      });
      m.on("mouseleave", "points", () => {
        m.getCanvas().style.cursor = "";
        popup.remove();
      });
      ready.current = true;
      apply();
    });
    return () => {
      ready.current = false;
      m.remove();
      map.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // apply view settings
  const apply = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    const q = latest.current;
    const vis = (id: string, v: boolean) => m.setLayoutProperty(id, "visibility", v ? "visible" : "none");
    vis("base-sat", q.basemap === "satellite");
    vis("base-streets", q.basemap === "streets");
    vis("base-dark", q.basemap === "dark");
    vis("s2-2023", q.imagery === "2023" || q.imagery === "blend");
    vis("s2-2025", q.imagery === "2025" || q.imagery === "blend");
    m.setPaintProperty("s2-2023", "raster-opacity", 1);
    m.setPaintProperty("s2-2025", "raster-opacity", q.imagery === "blend" ? q.blend : 1);
    for (const id of ["sites-fill", "sites-line", "top-halo", "top-label"]) vis(id, q.showSites);
    vis("points", q.showPoints);
    const ids = [...q.visibleIds];
    const filter: maplibregl.FilterSpecification = ["in", ["get", "site_id"], ["literal", ids]];
    m.setFilter("sites-fill", filter);
    m.setFilter("sites-line", filter);
    m.setFilter("top-halo", filter);
    m.setFilter("top-label", filter);
  };
  useEffect(apply, [p.basemap, p.imagery, p.blend, p.showSites, p.showPoints, p.visibleIds]); // eslint-disable-line react-hooks/exhaustive-deps

  // hover / selection feature-state
  const prevHov = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready.current) return;
    if (prevHov.current) m.setFeatureState({ source: "sites", id: prevHov.current }, { hov: false });
    if (p.hovered) m.setFeatureState({ source: "sites", id: p.hovered }, { hov: true });
    prevHov.current = p.hovered;
  }, [p.hovered]);

  const prevSel = useRef<string | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const run = () => {
      if (prevSel.current) m.setFeatureState({ source: "sites", id: prevSel.current }, { sel: false });
      prevSel.current = p.selected;
      if (!p.selected) return;
      m.setFeatureState({ source: "sites", id: p.selected }, { sel: true });
      const f = p.data.geo.features.find((x) => x.properties.site_id === p.selected);
      if (!f) return;
      let [x0, y0, x1, y1] = [180, 90, -180, -90];
      for (const poly of f.geometry.coordinates) for (const [x, y] of poly[0]) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
      m.fitBounds([[x0, y0], [x1, y1]], { padding: p.padding, maxZoom: 15, duration: 900 });
    };
    if (ready.current) run();
    else m.once("load", run);
  }, [p.selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // keep (source) data in sync with sites geojson (static, but cheap guard)
  useEffect(() => {
    const src = map.current?.getSource("sites") as GeoJSONSource | undefined;
    if (src && ready.current) src.setData(p.data.geo);
  }, [p.data.geo]);

  return (
    <div className="absolute inset-0">
      <div ref={el} className="h-full w-full" />
    </div>
  );
});
