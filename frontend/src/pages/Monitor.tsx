import { Crosshair, Layers, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Dataset } from "@/data/types";
import { MapView, type Basemap, type Imagery, type MapHandle } from "@/components/MapView";
import { Detail, Filmstrip, Legend, Overview, Queue, type QueueTab } from "@/components/panels";
import { cn } from "@/lib/cn";

const QW = 370;
const DW = 410;
const GAP = 12;

function Seg<T extends string>({ value, onChange, opts }: { value: T; onChange: (v: T) => void; opts: [T, string][] }) {
  return (
    <div className="glass flex rounded-xl p-1">
      {opts.map(([k, l]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          className={cn("rounded-lg px-2.5 py-1 text-[12px] font-medium transition", value === k ? "bg-accent/20 text-fg1 shadow-glow" : "text-fg2 hover:text-fg1")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

export function Monitor({ data, selected, onSelect }: { data: Dataset; selected: string | null; onSelect: (id: string | null) => void }) {
  const mapRef = useRef<MapHandle>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [tab, setTab] = useState<QueueTab>("all");
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<"priority" | "area">("priority");
  const [basemap, setBasemap] = useState<Basemap>("satellite");
  const [imagery, setImagery] = useState<Imagery>("2025");
  const [blend, setBlend] = useState(0.5);
  const [showSites, setShowSites] = useState(true);
  const [showPoints, setShowPoints] = useState(true);
  const [layersOpen, setLayersOpen] = useState(false);
  const [wide, setWide] = useState(() => innerWidth >= 1280);
  useEffect(() => {
    const f = () => setWide(innerWidth >= 1280);
    addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);

  const base = useMemo(
    () => data.sites.filter((s) => (!type || s.change_type === type) && (!q.trim() || s.site_id.includes(q.trim().toUpperCase()))),
    [data.sites, type, q],
  );
  const counts = useMemo<Record<QueueTab, number>>(() => ({
    all: base.length,
    top: base.filter((s) => s.priority_rank <= 20).length,
    high: base.filter((s) => s.confidence === "high").length,
    uncertain: base.filter((s) => s.confidence === "uncertain").length,
  }), [base]);
  const items = useMemo(() => {
    let r = base;
    if (tab === "top") r = r.filter((s) => s.priority_rank <= 20);
    if (tab === "high") r = r.filter((s) => s.confidence === "high");
    if (tab === "uncertain") r = r.filter((s) => s.confidence === "uncertain");
    return sort === "area" ? [...r].sort((a, b) => b.area_m2 - a.area_m2) : r;
  }, [base, tab, sort]);
  const visibleIds = useMemo(() => new Set(items.map((s) => s.site_id)), [items]);

  const site = selected ? data.sites.find((s) => s.site_id === selected) ?? null : null;
  const idx = site ? items.findIndex((s) => s.site_id === site.site_id) : -1;
  const go = useCallback((d: number) => idx >= 0 && items[idx + d] && onSelect(items[idx + d].site_id), [idx, items, onSelect]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || (e.target as HTMLElement)?.tagName === "SELECT") return;
      if (e.key === "Escape") onSelect(null);
      if (e.key === "ArrowDown" || e.key === "j") { e.preventDefault(); if (idx < 0 && items[0]) onSelect(items[0].site_id); else go(1); }
      if (e.key === "ArrowUp" || e.key === "k") { e.preventDefault(); go(-1); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [go, idx, items, onSelect]);

  useEffect(() => {
    if (selected) document.getElementById(`row-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const right = wide || site ? DW + GAP * 2 : GAP;
  const padding = { top: 70, left: QW + GAP * 2, right, bottom: 120 };

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <MapView
        ref={mapRef}
        data={data}
        visibleIds={visibleIds}
        selected={selected}
        hovered={hovered}
        onSelect={onSelect}
        onHover={setHovered}
        basemap={basemap}
        imagery={imagery}
        blend={blend}
        showSites={showSites}
        showPoints={showPoints}
        padding={padding}
      />

      <aside className="glass absolute bottom-3 left-3 top-3 z-20 overflow-hidden rounded-2xl" style={{ width: QW }}>
        <Queue
          data={data} items={items} tab={tab} onTab={setTab} counts={counts} q={q} onQ={setQ} type={type} onType={setType}
          sort={sort} onSort={setSort} selected={selected} hovered={hovered} onSelect={onSelect} onHover={setHovered}
        />
      </aside>

      {(site || wide) && (
        <aside className="glass absolute bottom-3 right-3 top-3 z-20 overflow-hidden rounded-2xl" style={{ width: DW }}>
          {site ? (
            <Detail
              key={site.site_id}
              s={site}
              chipsTopN={data.meta.chips_top_n}
              chip={data.meta.chips?.[site.site_id]}
              geom={data.geo.features.find((x) => x.properties.site_id === site.site_id)?.geometry}
              onClose={() => onSelect(null)}
              onPrev={idx > 0 ? () => go(-1) : undefined}
              onNext={idx >= 0 && idx < items.length - 1 ? () => go(1) : undefined}
              position={idx >= 0 ? `${idx + 1}/${items.length}` : undefined}
            />
          ) : (
            <Overview data={data} onSelect={onSelect} onType={(t) => { setType(t); setTab("all"); }} />
          )}
        </aside>
      )}

      {/* top map controls */}
      <div className="absolute top-3 z-10 flex flex-wrap items-center gap-2" style={{ left: QW + GAP * 2, right }}>
        <Seg<Imagery> value={imagery} onChange={setImagery} opts={[["2023", "2023-08-17"], ["2025", "2025-08-16"], ["blend", "Blend"], ["none", "Off"]]} />
        {imagery === "blend" && (
          <div className="glass flex items-center gap-2 rounded-xl px-3 py-1.5 text-[11px] text-fg2">
            2023
            <input type="range" min={0} max={100} value={Math.round(blend * 100)} onChange={(e) => setBlend(Number(e.target.value) / 100)} className="w-36 accent-[#22d3ee]" />
            2025
          </div>
        )}
        <div className="flex-1" />
        <Seg<Basemap> value={basemap} onChange={setBasemap} opts={[["satellite", "Satellite"], ["streets", "Streets"], ["dark", "Dark"]]} />
      </div>

      {/* right-side zoom / layer buttons */}
      <div className="absolute z-10 flex flex-col gap-1.5" style={{ right: right, top: 64 }}>
        {[
          [Plus, "Zoom in", () => mapRef.current?.zoomIn()],
          [Minus, "Zoom out", () => mapRef.current?.zoomOut()],
          [Crosshair, "Whole pilot area", () => mapRef.current?.home()],
          [Layers, "Layers", () => setLayersOpen((v) => !v)],
        ].map(([Icon, label, fn]) => {
          const I = Icon as typeof Plus;
          return (
            <button key={label as string} onClick={fn as () => void} title={label as string} aria-label={label as string} className="glass grid h-9 w-9 place-items-center rounded-xl text-fg2 hover:text-fg1">
              <I size={16} />
            </button>
          );
        })}
        {layersOpen && (
          <div className="glass absolute right-11 top-[126px] w-48 space-y-1.5 rounded-xl p-3 text-[12px]">
            <label className="flex items-center gap-2"><input type="checkbox" checked={showSites} onChange={(e) => setShowSites(e.target.checked)} /> Candidate sites</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={showPoints} onChange={(e) => setShowPoints(e.target.checked)} /> Sample check points</label>
          </div>
        )}
      </div>

      <div className="absolute z-10 hidden lg:block" style={{ left: QW + GAP * 2, bottom: 112 }}>
        <Legend />
      </div>
      <div className="absolute z-10" style={{ left: QW + GAP * 2, right, bottom: GAP }}>
        <div className="mx-auto max-w-[1000px]">
          <Filmstrip data={data} selected={selected} onSelect={onSelect} />
        </div>
      </div>
    </div>
  );
}
