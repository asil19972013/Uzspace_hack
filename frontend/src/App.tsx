import { BarChart3, BookOpen, ClipboardCheck, Map as MapIcon, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useDataset } from "@/data/load";
import { Logo } from "@/components/Logo";
import { Monitor } from "@/pages/Monitor";
import { MethodPage, SampleCheckPage, StatsPage } from "@/pages/Pages";
import { cn } from "@/lib/cn";
import { fmtInt } from "@/lib/format";

type Tab = "monitor" | "stats" | "check" | "method";
const TABS: [Tab, string, typeof MapIcon][] = [
  ["monitor", "Monitoring", MapIcon],
  ["stats", "Statistics", BarChart3],
  ["check", "Sample check", ClipboardCheck],
  ["method", "Method", BookOpen],
];

function fromHash(): { tab: Tab; site: string | null } {
  const h = location.hash.replace(/^#\/?/, "");
  const [t, s] = h.split("/");
  const tab = (TABS.find(([k]) => k === t)?.[0] ?? (/^CHG-\d+$/.test(t) ? "monitor" : "monitor")) as Tab;
  return { tab, site: /^CHG-\d+$/.test(s ?? "") ? s : /^CHG-\d+$/.test(t) ? t : null };
}

export function App() {
  const q = useDataset();
  const [{ tab, site }, setNav] = useState(fromHash);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const h = `#/${tab}${site ? `/${site}` : ""}`;
    if (location.hash !== h) history.replaceState(null, "", h);
  }, [tab, site]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem("ccrq-theme", dark ? "dark" : "light"); } catch { /* ignore */ }
  }, [dark]);

  const open = (id: string | null) => setNav({ tab: "monitor", site: id });
  const time = clock.toLocaleTimeString("en-GB", { timeZone: "Asia/Tashkent", hour12: false });

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-bg0">
      <header className="z-30 flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b bg-bg1/80 px-3 py-2 backdrop-blur sm:px-4 lg:h-14 lg:flex-nowrap lg:gap-4 lg:py-0">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:flex-none">
          <Logo size={30} />
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[15px] font-semibold text-accent text-glow">Construction Change Review Queue</div>
            <div className="truncate text-[10.5px] text-fg3">New Tashkent pilot area · Copernicus Sentinel-2 · 2023-08-17 → 2025-08-16</div>
          </div>
        </div>
        <nav aria-label="Main navigation" className="order-last -mx-3 flex w-[calc(100%+1.5rem)] gap-1 overflow-x-auto px-3 sm:-mx-4 sm:w-[calc(100%+2rem)] sm:px-4 lg:order-none lg:ml-4 lg:w-auto lg:flex-1">
          {TABS.map(([k, l, I]) => (
            <button
              key={k}
              onClick={() => setNav((n) => ({ ...n, tab: k }))}
              aria-current={tab === k ? "page" : undefined}
              className={cn("flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wider transition",
                tab === k ? "border border-accent/50 bg-accent/10 text-accent shadow-glow" : "text-fg2 hover:bg-bg3 hover:text-fg1")}
            >
              <I size={14} />{l}
            </button>
          ))}
        </nav>
        <div className="flex-1" />
        {q.data && (
          <span className="hidden items-center gap-2 rounded-lg border border-ok/30 bg-ok/10 px-2.5 py-1 text-[11.5px] text-ok xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-ok" />{fmtInt(q.data.meta.summary.sites)} sites · all <span className="font-mono">requires_review</span>
          </span>
        )}
        <div className="hidden text-right font-mono text-[12px] leading-tight lg:block">
          <div className="text-fg1">{time}</div>
          <div className="text-[10px] text-fg3">UTC+05</div>
        </div>
        <button onClick={() => setDark((d) => !d)} className="grid h-9 w-9 place-items-center rounded-lg border text-fg2 hover:text-fg1" aria-label="Toggle theme">
          {dark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">
        {q.isLoading && <div className="grid flex-1 place-items-center text-fg2">Loading review queue…</div>}
        {q.error && (
          <div className="grid flex-1 place-items-center p-6 text-center text-fg2">
            <div>
              <p className="text-fg1">Could not load the pipeline results ({String((q.error as Error).message)}).</p>
              <p className="mt-2">Serve the repository root and open <span className="font-mono">/dashboard/</span>:</p>
              <pre className="mt-2 rounded-lg bg-bg2 p-3 font-mono text-[12px]">python -m http.server 8000{"\n"}http://localhost:8000/dashboard/</pre>
            </div>
          </div>
        )}
        {q.data && tab === "monitor" && <Monitor data={q.data} selected={site} onSelect={(id) => setNav({ tab: "monitor", site: id })} />}
        {q.data && tab === "stats" && <StatsPage data={q.data} onOpen={open} />}
        {q.data && tab === "check" && <SampleCheckPage data={q.data} onOpen={open} />}
        {q.data && tab === "method" && <MethodPage data={q.data} />}
      </main>
    </div>
  );
}
