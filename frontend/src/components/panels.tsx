import { ArrowDownWideNarrow, ChevronLeft, ChevronRight, Download, ImageOff, MapPin, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { ChangeType, Confidence, Dataset, Site } from "@/data/types";
import { chipUrl, OUTPUTS } from "@/data/load";
import { cn } from "@/lib/cn";
import { frame, svgPath, tiles, WAYBACK, type Frame } from "@/lib/wayback";
import {
  CONF_CLS, fmtArea, fmtHa, fmtInt, tier, TIER_BG, TIER_HEX, TIER_LABEL, TIER_TEXT, TYPE_HEX, TYPE_LABEL,
} from "@/lib/format";

/* ------------------------------------------------------------------ small pieces */

export function StatusBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-md border border-ok/40 bg-ok/10 px-1.5 py-px font-mono text-[10.5px] text-ok", className)}>
      requires_review
    </span>
  );
}

export function ConfBadge({ c }: { c: Confidence }) {
  return <span className={cn("rounded-md border px-1.5 py-px text-[10.5px] font-medium", CONF_CLS[c])}>{c}</span>;
}

export function TypeChip({ t }: { t: ChangeType }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-bg3/80 px-1.5 py-px text-[10.5px] font-medium text-fg1">
      <span className="h-2 w-2 rounded-sm" style={{ background: TYPE_HEX[t] }} />
      {TYPE_LABEL[t]}
    </span>
  );
}

export function ScoreTile({ s, className }: { s: Site; className?: string }) {
  const tr = tier(s.priority_rank);
  return (
    <div
      className={cn("flex w-[46px] shrink-0 flex-col items-center justify-center rounded-lg text-white", TIER_BG[tr], className)}
      style={{ boxShadow: `0 0 16px ${TIER_HEX[tr]}55` }}
      title={`Priority score ${s.priority_score} / 100`}
    >
      <span className="text-[17px] font-bold leading-none tnum">{Math.round(s.priority_score)}</span>
      <span className="mt-0.5 text-[8.5px] font-semibold uppercase tracking-wider opacity-90">#{s.priority_rank}</span>
    </div>
  );
}

/** Half of a chip PNG: the chip is [image | image with site outline] side by side. */
export function ChipHalf({ id, year, outline, className }: { id: string; year: "2023" | "2025"; outline?: boolean; className?: string }) {
  const [ok, setOk] = useState(true);
  if (!ok) return <div className={cn("grid place-items-center bg-bg3 text-fg3", className)}><ImageOff size={14} /></div>;
  return (
    <div className={cn("overflow-hidden bg-bg3", className)}>
      <img
        src={chipUrl(id, year)}
        alt={`${id} ${year}`}
        onError={() => setOk(false)}
        className="h-full max-w-none object-cover"
        style={{ width: "200%", transform: outline ? "translateX(-50%)" : undefined }}
        loading="lazy"
      />
    </div>
  );
}

/* ------------------------------------------------------------------ queue */

export type QueueTab = "all" | "top" | "high" | "uncertain";

export function SiteRow({ s, selected, hovered, onSelect, onHover, chips }: {
  s: Site; selected: boolean; hovered: boolean; onSelect: () => void; onHover: (h: boolean) => void; chips: boolean;
}) {
  return (
    <li
      id={`row-${s.site_id}`}
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      className={cn(
        "relative flex cursor-pointer items-stretch gap-2.5 rounded-xl border px-2.5 py-2 transition duration-150",
        selected ? "border-accent/60 bg-accent/[.09] shadow-glow" : hovered ? "border-line-strong/25 bg-bg3/60" : "border-transparent hover:bg-bg3/50",
      )}
    >
      <ScoreTile s={s} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[12.5px] font-semibold text-fg1">{s.site_id}</span>
          <ConfBadge c={s.confidence} />
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-fg2">
          <span className="tnum">≈{fmtArea(s.area_m2)}</span>
          <span className="text-fg3">·</span>
          <span className="truncate">{s.period_1.slice(0, 4)}→{s.period_2.slice(0, 4)}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <TypeChip t={s.change_type} />
          <StatusBadge />
        </div>
      </div>
      {chips && <ChipHalf id={s.site_id} year="2025" className="h-[58px] w-[58px] shrink-0 rounded-lg" />}
    </li>
  );
}

export function Queue({ data, items, tab, onTab, counts, q, onQ, type, onType, sort, onSort, selected, hovered, onSelect, onHover }: {
  data: Dataset; items: Site[]; tab: QueueTab; onTab: (t: QueueTab) => void; counts: Record<QueueTab, number>;
  q: string; onQ: (v: string) => void; type: string; onType: (v: string) => void;
  sort: "priority" | "area"; onSort: (v: "priority" | "area") => void;
  selected: string | null; hovered: string | null; onSelect: (id: string) => void; onHover: (id: string | null) => void;
}) {
  const [limit, setLimit] = useState(120);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = items.slice(0, limit);
  const area = useMemo(() => items.reduce((a, s) => a + s.area_m2, 0), [items]);
  const TABS: [QueueTab, string][] = [["all", "All"], ["top", "Top 20"], ["high", "High"], ["uncertain", "Unsure"]];
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2.5 border-b p-3">
        <div className="flex gap-1 rounded-lg bg-bg2/80 p-1">
          {TABS.map(([k, l]) => (
            <button
              key={k}
              onClick={() => onTab(k)}
              className={cn("flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1 py-1 text-[11px] font-medium transition",
                tab === k ? "bg-bg1 text-fg1 shadow" : "text-fg2 hover:text-fg1")}
            >
              {l}<span className={cn("rounded px-1 text-[10px] tnum", tab === k ? "bg-accent/15 text-accent" : "text-fg3")}>{fmtInt(counts[k])}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <label className="relative flex-1">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg3" />
            <input value={q} onChange={(e) => onQ(e.target.value)} placeholder="Site ID, e.g. CHG-0001" className="field w-full pl-8" />
            {q && <button onClick={() => onQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-fg3 hover:text-fg1"><X size={13} /></button>}
          </label>
          <button
            onClick={() => onSort(sort === "priority" ? "area" : "priority")}
            className="field flex items-center gap-1.5 text-fg2 hover:text-fg1"
            title="Sort order"
          >
            <ArrowDownWideNarrow size={14} />{sort === "priority" ? "Priority" : "Area"}
          </button>
        </div>
        <select value={type} onChange={(e) => onType(e.target.value)} className="field w-full">
          <option value="">All change types</option>
          {(Object.keys(TYPE_LABEL) as ChangeType[]).map((t) => (
            <option key={t} value={t}>{TYPE_LABEL[t]} ({fmtInt(data.meta.summary.by_type[t] ?? 0)})</option>
          ))}
        </select>
      </div>
      <ul
        ref={listRef}
        role="listbox"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2"
        onScroll={(e) => {
          const t = e.currentTarget;
          if (t.scrollTop + t.clientHeight > t.scrollHeight - 400 && limit < items.length) setLimit((l) => l + 120);
        }}
      >
        {shown.map((s) => (
          <SiteRow
            key={s.site_id}
            s={s}
            selected={selected === s.site_id}
            hovered={hovered === s.site_id}
            onSelect={() => onSelect(s.site_id)}
            onHover={(h) => onHover(h ? s.site_id : null)}
            chips={s.priority_rank <= data.meta.chips_top_n}
          />
        ))}
        {!items.length && <li className="p-6 text-center text-fg3">No sites match these filters.</li>}
      </ul>
      <div className="flex items-center justify-between border-t px-3 py-2 text-[12px] text-fg2">
        <span className="tnum"><b className="text-fg1">{fmtInt(items.length)}</b> sites · {fmtHa(area)} ha</span>
        <a href={`${OUTPUTS}review_queue.csv`} download className="flex items-center gap-1.5 hover:text-fg1"><Download size={13} /> Export CSV</a>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ detail */

function WaybackImage({ release, f, geom, outline }: { release: number; f: Frame; geom?: GeoJSON.MultiPolygon; outline: boolean }) {
  const ts = useMemo(() => tiles(release, f), [release, f]);
  const d = useMemo(() => (geom ? svgPath(geom, f) : ""), [geom, f]);
  return (
    <div className="absolute inset-0 overflow-hidden bg-bg3">
      {ts.map((t) => (
        <img key={t.key} src={t.src} alt="" draggable={false} className="absolute max-w-none"
          style={{ left: `${t.left}%`, top: `${t.top}%`, width: `${t.size}%`, height: `${t.size}%` }} />
      ))}
      {outline && d && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <path d={d} fill="rgba(255,0,200,.12)" stroke="#ff00c8" strokeWidth="0.45" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} fillRule="evenodd" />
        </svg>
      )}
    </div>
  );
}

export function BeforeAfter({ id, chip, geom }: { id: string; chip?: [number, number, number]; geom?: GeoJSON.MultiPolygon }) {
  const [pos, setPos] = useState(50);
  const [outline, setOutline] = useState(true);
  const [mode, setMode] = useState<"s2" | "hires">("s2");
  const box = useRef<HTMLDivElement>(null);
  const f = useMemo(() => (chip ? frame(chip[0], chip[1], chip[2]) : null), [chip]);
  const move = (x: number) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setPos(Math.max(0, Math.min(100, ((x - r.left) / r.width) * 100)));
  };
  const hi = mode === "hires" && f;
  const left = hi ? <WaybackImage release={WAYBACK.t1.release} f={f} geom={geom} outline={outline} /> : <ChipHalf id={id} year="2023" outline={outline} className="absolute inset-0" />;
  const right = hi ? <WaybackImage release={WAYBACK.t2.release} f={f} geom={geom} outline={outline} /> : <ChipHalf id={id} year="2025" outline={outline} className="absolute inset-0" />;
  return (
    <div>
      <div className="mb-2 flex gap-1 rounded-lg bg-bg2/80 p-1 text-[11.5px]">
        {([["s2", "Sentinel-2 · 10 m (evidence)"], ["hires", "High-res · Esri Wayback (context)"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setMode(k)} disabled={k === "hires" && !f}
            className={cn("flex-1 rounded-md px-2 py-1 font-medium transition disabled:opacity-40", mode === k ? "bg-bg1 text-fg1 shadow" : "text-fg2 hover:text-fg1")}>
            {l}
          </button>
        ))}
      </div>
      <div
        ref={box}
        className="relative aspect-square w-full cursor-ew-resize select-none overflow-hidden rounded-xl border"
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); move(e.clientX); }}
        onPointerMove={(e) => e.buttons && move(e.clientX)}
      >
        {right}
        <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>{left}</div>
        <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_#000]" style={{ left: `${pos}%` }}>
          <div className="absolute top-1/2 -ml-3 -mt-3 grid h-6 w-6 place-items-center rounded-full bg-white text-[10px] font-bold text-black shadow">⇆</div>
        </div>
        <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10.5px] text-white">{hi ? `Wayback ${WAYBACK.t1.label}` : "S2 2023-08-17"}</span>
        <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[10.5px] text-white">{hi ? `Wayback ${WAYBACK.t2.label}` : "S2 2025-08-16"}</span>
      </div>
      <div className="mt-1.5 flex items-start justify-between gap-2 text-[11px] text-fg3">
        <span>
          {hi
            ? "Esri World Imagery Wayback, display only. Capture date is on or before the release date and may differ from the Sentinel-2 dates: context, not change evidence."
            : `Drag to compare · Copernicus Sentinel-2B L2A, 10 m pixels · ${chip ? `${chip[2]} m square` : ""}`}
        </span>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={outline} onChange={(e) => setOutline(e.target.checked)} /> outline
        </label>
      </div>
    </div>
  );
}

function KV({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-fg3">{k}</dt>
      <dd className="text-fg1">{children}</dd>
    </>
  );
}

export function Detail({ s, chipsTopN, chip, geom, onClose, onPrev, onNext, position }: {
  s: Site; chipsTopN: number; chip?: [number, number, number]; geom?: GeoJSON.MultiPolygon;
  onClose: () => void; onPrev?: () => void; onNext?: () => void; position?: string;
}) {
  const [note, caveat] = s.evidence_note.split(" Caveat: ");
  const tr = tier(s.priority_rank);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start gap-3 border-b p-4">
        <ScoreTile s={s} className="h-[54px] w-[54px]" />
        <div className="min-w-0 flex-1">
          <h2 className="whitespace-nowrap font-mono text-[17px] font-semibold">{s.site_id}</h2>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <StatusBadge />
            <TypeChip t={s.change_type} />
            <ConfBadge c={s.confidence} />
            <span className={cn("text-[11px] font-semibold", TIER_TEXT[tr])}>{TIER_LABEL[tr]}</span>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          {position && <span className="mr-1 text-[11px] text-fg3 tnum">{position}</span>}
          <button disabled={!onPrev} onClick={onPrev} className="rounded-md p-1.5 text-fg2 hover:bg-bg3 disabled:opacity-30" aria-label="Previous site"><ChevronLeft size={16} /></button>
          <button disabled={!onNext} onClick={onNext} className="rounded-md p-1.5 text-fg2 hover:bg-bg3 disabled:opacity-30" aria-label="Next site"><ChevronRight size={16} /></button>
          <button onClick={onClose} className="rounded-md p-1.5 text-fg2 hover:bg-bg3" aria-label="Close"><X size={16} /></button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {s.priority_rank <= chipsTopN ? (
          <BeforeAfter id={s.site_id} chip={chip} geom={geom} />
        ) : (
          <div className="rounded-xl border border-dashed p-4 text-[12px] text-fg2">
            Before/after chips are generated for the top {chipsTopN} sites. Use the <b>2023 / 2025 / Blend</b> imagery switch on the map to compare this site.
          </div>
        )}
        <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-[12.5px]">
          <KV k="Area">{fmtInt(s.area_m2)} m² <span className="text-fg3">({fmtHa(s.area_m2)} ha, EPSG:32642)</span></KV>
          <KV k="Location"><span className="inline-flex items-center gap-1 font-mono text-[12px]"><MapPin size={12} />{s.lat.toFixed(5)}, {s.lon.toFixed(5)}</span></KV>
          <KV k="Periods">{s.period_1} → {s.period_2}</KV>
          <KV k="Priority">rank {s.priority_rank} · score {s.priority_score} / 100</KV>
          <KV k="Sensors">{s.sensors_used === "S2" ? "Sentinel-2 (optical)" : s.sensors_used}</KV>
        </dl>
        <section>
          <h3 className="section-title mb-1.5">Why review this site</h3>
          <p className="text-[12.5px] leading-relaxed text-fg1">{s.priority_reason.replace(/^Rank \d+: /, "")}</p>
        </section>
        <section>
          <h3 className="section-title mb-1.5">Evidence</h3>
          <p className="text-[12.5px] leading-relaxed text-fg2">{note.replace(" Physical change only; no legal status implied.", "")}</p>
          {caveat && (
            <p className="mt-2 rounded-lg border border-risk-mid/30 bg-risk-mid/10 p-2 text-[12px] text-fg1">
              <b className="text-risk-mid">Caveat:</b> {caveat.replace(" Physical change only; no legal status implied.", "")}
            </p>
          )}
        </section>
        <p className="rounded-lg border bg-bg2 p-2.5 text-[11.5px] text-fg2">
          Status <b className="font-mono text-ok">requires_review</b>: the satellite shows a physical change only. It does not show whether the work has
          legal approval. A missing approval record never changes this status.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ overview (right panel) */

function Kpi({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  return (
    <div className="rounded-xl border bg-bg2/70 p-3">
      <div className="text-[24px] font-bold leading-none tnum" style={{ color }}>{value}</div>
      <div className="mt-1.5 text-[11.5px] text-fg2">{label}</div>
      {sub && <div className="text-[10.5px] text-fg3">{sub}</div>}
    </div>
  );
}

export function Overview({ data, onSelect, onType }: { data: Dataset; onSelect: (id: string) => void; onType: (t: string) => void }) {
  const S = data.meta.summary;
  const types = (Object.entries(S.by_type) as [ChangeType, number][]).sort((a, b) => b[1] - a[1]);
  const areaByType = useMemo(() => {
    const m: Record<string, number> = {};
    data.sites.forEach((s) => (m[s.change_type] = (m[s.change_type] ?? 0) + s.area_m2));
    return m;
  }, [data.sites]);
  const maxType = Math.max(...types.map(([, n]) => n));
  const v = S.validation;
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="border-b p-4">
        <div className="section-title">Overview</div>
        <div className="mt-0.5 text-[11.5px] text-fg3">{fmtInt(S.area_m2)} m² · {S.area_ha.toLocaleString("en-US")} ha candidate area</div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Kpi label="Candidate sites" value={fmtInt(S.sites)} sub={`MMU ${fmtInt(S.mmu_m2)} m², 8-connected`} color="rgb(var(--accent))" />
          <Kpi label="Total area, ha" value={S.area_ha.toLocaleString("en-US", { maximumFractionDigits: 0 })} sub="inside pilot boundary" color="rgb(var(--accent-2))" />
          <Kpi label="High confidence" value={fmtInt(S.by_confidence.high ?? 0)} sub="strong structure evidence" color="rgb(var(--ok))" />
          <Kpi label="Requires review" value={fmtInt(S.sites)} sub="every site, no legal status" color="rgb(var(--risk-mid))" />
        </div>
      </div>
      <div className="border-b p-4">
        <div className="section-title mb-2">Priority targets</div>
        <ul className="space-y-1.5">
          {data.sites.slice(0, 6).map((s) => (
            <li key={s.site_id}>
              <button onClick={() => onSelect(s.site_id)} className="flex w-full items-center gap-2.5 rounded-xl border bg-bg2/60 p-2 text-left transition hover:border-accent/50 hover:bg-bg3/60">
                <ChipHalf id={s.site_id} year="2025" className="h-11 w-11 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[12.5px] font-semibold">{s.site_id}</span>
                    <span className="text-[13px] font-bold text-risk-high tnum">{Math.round(s.priority_score)}</span>
                  </div>
                  <div className="truncate text-[11px] text-fg2">{TYPE_LABEL[s.change_type]} · ≈{fmtArea(s.area_m2)}</div>
                  <div className="mt-1 h-1 rounded-full bg-bg3"><div className="h-1 rounded-full bg-risk-high" style={{ width: `${s.priority_score}%` }} /></div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="border-b p-4">
        <div className="section-title mb-2">Change types</div>
        <ul className="space-y-2">
          {types.map(([t, n]) => (
            <li key={t}>
              <button onClick={() => onType(t)} className="w-full text-left">
                <div className="flex justify-between text-[12px]"><span>{TYPE_LABEL[t]}</span><span className="text-fg2 tnum">{fmtInt(n)} · {fmtHa(areaByType[t] ?? 0)} ha</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-bg3"><div className="h-1.5 rounded-full" style={{ width: `${(n / maxType) * 100}%`, background: TYPE_HEX[t] }} /></div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="p-4">
        <div className="section-title mb-2">Sample check · 26 points</div>
        <div className="grid grid-cols-5 gap-1 text-center">
          {[["Supp.", v.supported_detections, "#34d399"], ["FP", v.false_positives, "#f85252"], ["Missed", v.missed_changes, "#fba624"], ["Unch.", v.correctly_unchanged, "#60a5fa"], ["Unc.", v.uncertain_cases, "#94a3b8"]].map(([l, n, c]) => (
            <div key={l as string} className="rounded-lg border bg-bg2/70 py-1.5">
              <div className="text-[17px] font-bold tnum" style={{ color: c as string }}>{n as number}</div>
              <div className="text-[10px] text-fg3">{l as string}</div>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[10.5px] leading-snug text-fg3">Agreement with image-based reference labels from the same Sentinel-2 pair. Not field truth, not an area-wide accuracy estimate.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ filmstrip (bottom) */

export function Filmstrip({ data, selected, onSelect }: { data: Dataset; selected: string | null; onSelect: (id: string) => void }) {
  const top = data.sites.slice(0, 20);
  return (
    <div className="glass rounded-2xl p-2.5">
      <div className="mb-1.5 flex items-center justify-between px-1">
        <span className="hud-label">Top 20 review sites · 2025-08-16</span>
        <span className="text-[10.5px] text-fg3">click to open</span>
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {top.map((s) => (
          <button
            key={s.site_id}
            onClick={() => onSelect(s.site_id)}
            className={cn("relative shrink-0 overflow-hidden rounded-lg border-2 transition", selected === s.site_id ? "border-white" : "border-transparent hover:border-accent/70")}
            title={`${s.site_id} · ${fmtArea(s.area_m2)}`}
          >
            <ChipHalf id={s.site_id} year="2025" className="h-[56px] w-[56px]" />
            <span className="absolute right-0.5 top-0.5 rounded bg-risk-high px-1 text-[9.5px] font-bold text-white tnum">{s.priority_rank}</span>
            <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center font-mono text-[9px] text-white">{s.site_id.slice(4)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ legend */

export function Legend() {
  return (
    <div className="glass w-[190px] rounded-xl p-3 text-[11.5px]">
      <div className="hud-label mb-1.5">Review priority</div>
      {(["top", "next", "rest"] as const).map((t) => (
        <div key={t} className="flex items-center gap-2 py-0.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: TIER_HEX[t] }} />{TIER_LABEL[t]}
        </div>
      ))}
      <div className="hud-label mb-1 mt-2.5">Sample check points</div>
      {[["Supported", "#34d399"], ["False positive", "#f85252"], ["Missed", "#fba624"], ["Correctly unchanged", "#60a5fa"], ["Uncertain", "#94a3b8"]].map(([l, c]) => (
        <div key={l} className="flex items-center gap-2 py-0.5">
          <span className="h-2.5 w-2.5 rounded-full border border-black" style={{ background: c }} />{l}
        </div>
      ))}
      <div className="mt-2 flex items-center gap-2"><span className="w-4 border-t-2 border-dashed border-[#22d3ee]" />Pilot boundary</div>
    </div>
  );
}
