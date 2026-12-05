import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useMemo } from "react";
import type { ChangeType, Dataset } from "@/data/types";
import { ROOT } from "@/data/load";
import { ConfBadge, ScoreTile, TypeChip } from "@/components/panels";
import { CAT, CATS, fmtArea, fmtHa, fmtInt, TYPE_HEX, TYPE_LABEL } from "@/lib/format";
import { cn } from "@/lib/cn";

const axis = { stroke: "rgb(var(--fg-3))", fontSize: 11 };
const tip = {
  contentStyle: { background: "rgb(var(--bg-1))", border: "1px solid rgb(var(--line) / .2)", borderRadius: 10, fontSize: 12 },
  labelStyle: { color: "rgb(var(--fg-1))" },
  cursor: { fill: "rgb(var(--accent) / .08)" },
};

function Page({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1240px] space-y-4 p-5">
        <div>
          <h1 className="text-[20px] font-semibold">{title}</h1>
          <p className="text-[12.5px] text-fg2">{sub}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

function Card({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("card p-4", className)}>
      <h2 className="section-title mb-3">{title}</h2>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ statistics */

const SIZE_CLASSES: [string, number, number][] = [
  ["0.1–0.2 ha", 1000, 2000], ["0.2–0.5 ha", 2000, 5000], ["0.5–1 ha", 5000, 10000],
  ["1–5 ha", 10000, 50000], ["5–20 ha", 50000, 200000], ["> 20 ha", 200000, Infinity],
];

export function StatsPage({ data, onOpen }: { data: Dataset; onOpen: (id: string) => void }) {
  const S = data.meta.summary;
  const byType = useMemo(() => {
    const m = new Map<ChangeType, { n: number; ha: number }>();
    data.sites.forEach((s) => {
      const v = m.get(s.change_type) ?? { n: 0, ha: 0 };
      v.n++; v.ha += s.area_m2 / 1e4;
      m.set(s.change_type, v);
    });
    return [...m].map(([t, v]) => ({ t, name: TYPE_LABEL[t], n: v.n, ha: Math.round(v.ha) })).sort((a, b) => b.n - a.n);
  }, [data.sites]);
  const bySize = useMemo(() => SIZE_CLASSES.map(([name, lo, hi]) => {
    const r = data.sites.filter((s) => s.area_m2 >= lo && s.area_m2 < hi);
    return { name, n: r.length, ha: Math.round(r.reduce((a, s) => a + s.area_m2, 0) / 1e4) };
  }), [data.sites]);
  const byScore = useMemo(() => Array.from({ length: 10 }, (_, i) => ({
    name: `${i * 10}–${i * 10 + 10}`,
    n: data.sites.filter((s) => s.priority_score >= i * 10 && (s.priority_score < i * 10 + 10 || (i === 9 && s.priority_score <= 100))).length,
  })), [data.sites]);
  const byConf = (["high", "medium", "uncertain"] as const).map((c) => ({ name: c, n: S.by_confidence[c] ?? 0 }));
  const top20ha = data.sites.slice(0, 20).reduce((a, s) => a + s.area_m2, 0);

  return (
    <Page title="Statistics" sub={`All ${fmtInt(S.sites)} candidate sites inside the pilot boundary · Sentinel-2 ${data.meta.period_1} vs ${data.meta.period_2} · areas in EPSG:32642`}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Candidate sites", fmtInt(S.sites), `MMU ${fmtInt(S.mmu_m2)} m²`],
          ["Total area", `${S.area_ha.toLocaleString("en-US")} ha`, `${fmtInt(S.area_m2)} m²`],
          ["Top 20 sites cover", `${fmtHa(top20ha)} ha`, `${Math.round((top20ha / S.area_m2) * 100)}% of the candidate area`],
          ["High confidence", fmtInt(S.by_confidence.high ?? 0), `${Math.round(((S.by_confidence.high ?? 0) / S.sites) * 100)}% of sites`],
        ].map(([l, v, s]) => (
          <div key={l} className="card p-4">
            <div className="hud-label">{l}</div>
            <div className="mt-1 text-[24px] font-bold text-glow tnum">{v}</div>
            <div className="text-[11.5px] text-fg3">{s}</div>
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Sites by change type">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byType} layout="vertical" margin={{ left: 30 }}>
              <CartesianGrid horizontal={false} stroke="rgb(var(--line) / .12)" />
              <XAxis type="number" {...axis} />
              <YAxis type="category" dataKey="name" width={120} {...axis} />
              <Tooltip {...tip} formatter={(v: number, k: string) => [fmtInt(v), k === "n" ? "sites" : "ha"]} />
              <Bar dataKey="n" radius={[0, 6, 6, 0]}>{byType.map((d) => <Cell key={d.t} fill={TYPE_HEX[d.t]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Area by change type (ha)">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={byType} layout="vertical" margin={{ left: 30 }}>
              <CartesianGrid horizontal={false} stroke="rgb(var(--line) / .12)" />
              <XAxis type="number" {...axis} />
              <YAxis type="category" dataKey="name" width={120} {...axis} />
              <Tooltip {...tip} formatter={(v: number) => [`${fmtInt(v)} ha`, "area"]} />
              <Bar dataKey="ha" radius={[0, 6, 6, 0]}>{byType.map((d) => <Cell key={d.t} fill={TYPE_HEX[d.t]} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
        <Card title="Site size classes">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={bySize}>
              <CartesianGrid vertical={false} stroke="rgb(var(--line) / .12)" />
              <XAxis dataKey="name" {...axis} />
              <YAxis {...axis} />
              <Tooltip {...tip} formatter={(v: number, k: string) => [fmtInt(v), k === "n" ? "sites" : "ha"]} />
              <Bar dataKey="n" fill="rgb(var(--accent))" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-1 text-[11.5px] text-fg3">Many small sites, few large ones: {fmtInt(bySize[0].n + bySize[1].n)} sites are under 0.5 ha, but the {bySize[5].n} sites over 20 ha hold {fmtInt(bySize[5].ha)} ha.</p>
        </Card>
        <Card title="Priority score distribution">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={byScore}>
              <CartesianGrid vertical={false} stroke="rgb(var(--line) / .12)" />
              <XAxis dataKey="name" {...axis} />
              <YAxis {...axis} />
              <Tooltip {...tip} formatter={(v: number) => [fmtInt(v), "sites"]} />
              <Bar dataKey="n" fill="rgb(var(--accent-2))" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <div className="mt-1 flex gap-2 text-[11.5px] text-fg2">
            Confidence: {byConf.map((c) => <span key={c.name} className="flex items-center gap-1"><ConfBadge c={c.name} /> {fmtInt(c.n)}</span>)}
          </div>
        </Card>
      </div>
      <Card title="Top 20 review sites">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="text-left text-fg3">
              <tr className="border-b"><th className="py-2 pr-2">Site</th><th className="pr-2">Type</th><th className="pr-2">Area</th><th className="pr-2">Confidence</th><th>Priority reason</th></tr>
            </thead>
            <tbody>
              {data.sites.slice(0, 20).map((s) => (
                <tr key={s.site_id} onClick={() => onOpen(s.site_id)} className="cursor-pointer border-b align-top hover:bg-bg3/50">
                  <td className="py-2 pr-2"><div className="flex items-center gap-2"><ScoreTile s={s} className="h-10 w-10" /><span className="font-mono font-semibold">{s.site_id}</span></div></td>
                  <td className="py-2 pr-2"><TypeChip t={s.change_type} /></td>
                  <td className="py-2 pr-2 tnum">{fmtArea(s.area_m2)}</td>
                  <td className="py-2 pr-2"><ConfBadge c={s.confidence} /></td>
                  <td className="py-2 text-fg2">{s.priority_reason.replace(/^Rank \d+: /, "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </Page>
  );
}

/* ------------------------------------------------------------------ sample check */

const NOTES: Record<string, string> = {
  "VAL-01": "Graded ground with new structures.",
  "VAL-03": "New structures detected.",
  "VAL-05": "Inside the large New Tashkent development cluster.",
  "VAL-02": "Changed (NDVI −0.27) but 2025 surface keeps a dry-vegetation signature (B12/B11 0.72, redness 0.35); building mixed with dry ground in one 10 m pixel.",
  "VAL-04": "Small structures inside an existing village; garden vegetation keeps NDVI at 0.27 (> 0.25) and B12/B11 0.69.",
  "VAL-06": "Surface stays partly vegetated in 2025 (NDVI 0.47).",
  "VAL-07": "Green field → bright tan earthworks; fails B12/B11 (0.68) and redness (0.42): spectrally like a harvested field.",
  "VAL-08": "Nearest candidate site is 15.8 m away, just outside the 10 m matching radius.",
  "VAL-09": "Same as VAL-07: B12/B11 0.74, redness 0.38.",
  "VAL-10": "Bare ground, fails B12/B11 only (0.77 vs 0.80 minimum).",
  "VAL-14": "5 m from the edge of the large development cluster: an unchanged strip absorbed by a very large connected site.",
};

export function SampleCheckPage({ data, onOpen }: { data: Dataset; onOpen: (id: string) => void }) {
  const v = data.meta.summary.validation;
  const total = CATS.reduce((a, c) => a + v[c], 0);
  return (
    <Page title="Sample check · 26 validation points" sub="Parameters were frozen on the 8 development points before this check was run once. Point counts as flagged if inside a site polygon or within 10 m of one.">
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card title="Diagnostic categories (mutually exclusive)">
          <table className="w-full text-[12.5px]">
            <thead className="text-left text-fg3"><tr className="border-b"><th className="py-2">Category</th><th>Reference</th><th>Queue output</th><th className="text-right">Count</th></tr></thead>
            <tbody>
              {CATS.map((c) => (
                <tr key={c} className="border-b">
                  <td className="py-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: CAT[c].hex }} />{CAT[c].label}</td>
                  <td className="font-mono text-[11.5px] text-fg2">{CAT[c].ref}</td>
                  <td className="font-mono text-[11.5px] text-fg2">{CAT[c].out}</td>
                  <td className="text-right text-[16px] font-bold tnum">{v[c]}</td>
                </tr>
              ))}
              <tr><td className="py-2 font-semibold">Total</td><td /><td /><td className="text-right text-[16px] font-bold tnum">{total}</td></tr>
            </tbody>
          </table>
        </Card>
        <Card title="Baseline comparison (same 26 points)">
          {data.baseline.length ? (
            <table className="w-full text-[12.5px]">
              <thead className="text-left text-fg3"><tr className="border-b"><th className="py-2">Method</th><th className="text-right">Sites</th><th className="text-right">ha</th><th className="text-right">Supp.</th><th className="text-right">FP</th><th className="text-right">Missed</th><th className="text-right">Unch.</th></tr></thead>
              <tbody>
                {data.baseline.map((b) => (
                  <tr key={b.method} className={cn("border-b", b.method === "our_rule" && "font-semibold")}>
                    <td className="py-2">{b.method === "our_rule" ? "Our rule (submitted)" : "NDVI-loss baseline"}</td>
                    <td className="text-right tnum">{fmtInt(b.sites)}</td>
                    <td className="text-right tnum">{fmtInt(b.area_ha)}</td>
                    <td className="text-right tnum">{b.supported_detections}</td>
                    <td className="text-right tnum">{b.false_positives}</td>
                    <td className="text-right tnum">{b.missed_changes}</td>
                    <td className="text-right tnum">{b.correctly_unchanged}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-fg3">Run python -m pipeline.baseline to add this table.</p>}
          <p className="mt-3 text-[12px] leading-relaxed text-fg2">
            The baseline agrees better with the reference labels, which were themselves derived from ΔNDVI on the same image pair, but flags 42% more area,
            much of it harvested fields. Switching after seeing these numbers would be tuning on the validation set, so the frozen rule stays submitted.
          </p>
        </Card>
      </div>
      <Card title="Per-point results">
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="text-left text-fg3"><tr className="border-b"><th className="py-2 pr-2">Point</th><th className="pr-2">Reference</th><th className="pr-2">Stratum</th><th className="pr-2">Queue output</th><th className="pr-2">Category</th><th className="pr-2">Site</th><th>Note</th></tr></thead>
            <tbody>
              {data.points.map((p) => (
                <tr key={p.point_id} className="border-b align-top">
                  <td className="whitespace-nowrap py-1.5 pr-2 font-mono">{p.point_id}</td>
                  <td className="pr-2 font-mono text-[11.5px]">{p.suggested_label}</td>
                  <td className="pr-2 text-fg2">{p.stratum.replace(/_/g, " ")}</td>
                  <td className="pr-2 font-mono text-[11.5px]">{p.model_output}</td>
                  <td className="pr-2"><span className="whitespace-nowrap rounded-md px-1.5 py-px text-[11px] font-medium" style={{ background: `${CAT[p.category].hex}22`, color: CAT[p.category].hex }}>{CAT[p.category].label}</span></td>
                  <td className="pr-2">{p.site_id ? <button onClick={() => onOpen(p.site_id)} className="whitespace-nowrap font-mono text-accent hover:underline">{p.site_id}</button> : <span className="text-fg3">—</span>}</td>
                  <td className="text-fg2">{NOTES[p.point_id] ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Contact sheet (2023 | 2025, point marked, site outlines in magenta)">
        <img src={`${ROOT}docs/validation_contact_sheet.png`} alt="Validation contact sheet" className="w-full rounded-lg border" style={{ imageRendering: "pixelated" }} />
      </Card>
      <Card title="Limitations">
        <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-fg2">
          <li>Reference labels come from the same Sentinel-2 pair (with Sentinel-1A RTC QA): this is agreement with image-based labels, not field-verified ground truth.</li>
          <li>26 points describe this sample only. They are not an area-wide accuracy estimate and say nothing about how much construction in the area lacks approval.</li>
          <li>10 m pixels: single small buildings and changes inside existing villages are often missed.</li>
          <li>Early earthworks on former farmland look like harvested fields to the redness and B12/B11 tests.</li>
        </ul>
      </Card>
    </Page>
  );
}

/* ------------------------------------------------------------------ method */

export function MethodPage({ data }: { data: Dataset }) {
  return (
    <Page title="Method" sub="Transparent, reproducible rule-based change detection. Full text in docs/METHOD.md; run with python -m pipeline.run.">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="1 · Pixel rule (all must hold)">
          <ol className="list-decimal space-y-1 pl-5 text-[12.5px] text-fg2">
            <li><b className="text-fg1">Changed:</b> NDVI drop ≥ 0.10 or visible brightening ≥ 0.04</li>
            <li><b className="text-fg1">Not vegetated in 2025:</b> NDVI ≤ 0.25</li>
            <li><b className="text-fg1">Mineral / built surface:</b> B12/B11 ≥ 0.80 (dry stubble absorbs at 2.2 µm, ≈0.70)</li>
            <li><b className="text-fg1">Not yellow field or steppe:</b> (B04−B02)/(B04+B02) ≤ 0.34</li>
            <li><b className="text-fg1">Bright:</b> visible reflectance ≥ 0.12</li>
            <li><b className="text-fg1">Not water:</b> MNDWI &lt; 0</li>
          </ol>
          <p className="mt-2 text-[11.5px] text-fg3">Thresholds set on the 8 development points and visual comparison of construction areas, harvested fields and dry hills. Validation points not used.</p>
        </Card>
        <Card title="2 · Sites">
          <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-fg2">
            <li>8-connected pixel groups, no buffer merge</li>
            <li>MMU {fmtInt(data.meta.summary.mmu_m2)} m² (10 pixels, challenge default)</li>
            <li>Exact pixel-edge polygons; area = pixels × 100 m², computed in EPSG:32642</li>
            <li>lat/lon (EPSG:4326) = centre of the most interior pixel, always inside the polygon</li>
          </ul>
        </Card>
        <Card title="3 · Review priority (0–100)">
          <table className="w-full text-[12.5px]">
            <tbody>
              {[["Area", "0.30", "log scale, 1,000 m² → 100 ha"], ["Structure", "0.40", "new texture + very bright spots (roofs, concrete, roads)"], ["Brightening", "0.10", "visible reflectance gain"], ["Green loss", "0.10", "2023 NDVI: expansion into crop / green land"], ["Road access", "0.10", "distance to a drivable OSM road (context only)"]].map(([a, b, c]) => (
                <tr key={a} className="border-b"><td className="py-1.5 font-medium">{a}</td><td className="font-mono">{b}</td><td className="text-fg2">{c}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11.5px] text-fg3">Ranking changes only the order, never which sites are flagged.</p>
        </Card>
        <Card title="4 · Guardrails">
          <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-fg2">
            <li>Every site: <span className="font-mono text-ok">requires_review</span>. Physical change only, no legal judgement.</li>
            <li>No approval records used (real or synthetic); a missing record never changes the status.</li>
            <li>Sites are physical locations only: no owners, no names, no cadastral joins.</li>
            <li>OSM buildings not used: "not in OSM" is never evidence.</li>
            <li>Demolition / regrading and road resurfacing are flagged as caveats in the evidence note.</li>
          </ul>
        </Card>
      </div>
      <Card title="Data">
        <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-fg2">
          <li>Copernicus Sentinel-2B L2A, tile 42TWL, orbit R034: {data.meta.period_1} and {data.meta.period_2}, 100% cloud-free (official data pack). Contains modified Copernicus Sentinel data [2023, 2025].</li>
          <li>Pilot boundary 01_aoi/pilot_boundary.gpkg (527.0 km²); OSM roads (ODbL) for ranking context.</li>
          <li>Basemaps for display only: Esri World Imagery, OpenStreetMap.</li>
        </ul>
      </Card>
    </Page>
  );
}

