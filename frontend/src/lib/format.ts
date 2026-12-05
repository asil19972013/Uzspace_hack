import type { Category, ChangeType, Confidence } from "@/data/types";

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");
export const fmtHa = (m2: number) => (m2 / 10000).toLocaleString("en-US", { maximumFractionDigits: m2 >= 1e5 ? 1 : 2 });
export const fmtArea = (m2: number) => (m2 >= 10000 ? `${fmtHa(m2)} ha` : `${fmtInt(m2)} m²`);

/** Review tier from the rank: what the officer should look at first. */
export type Tier = "top" | "next" | "rest";
export const tier = (rank: number): Tier => (rank <= 20 ? "top" : rank <= 100 ? "next" : "rest");
export const TIER_LABEL: Record<Tier, string> = { top: "Top 20", next: "Rank 21–100", rest: "Rank 101+" };
export const TIER_HEX: Record<Tier, string> = { top: "#f85252", next: "#fba624", rest: "#eac71e" };
export const TIER_BG: Record<Tier, string> = { top: "bg-risk-high", next: "bg-risk-mid", rest: "bg-risk-low" };
export const TIER_TEXT: Record<Tier, string> = { top: "text-risk-high", next: "text-risk-mid", rest: "text-risk-low" };

export const TYPE_LABEL: Record<ChangeType, string> = {
  building_footprint: "Building footprint",
  paved_surface: "Paved surface",
  earthworks: "Earthworks",
  road: "Road / corridor",
  other: "Mixed development",
};
export const TYPE_HEX: Record<ChangeType, string> = {
  building_footprint: "#c084fc", paved_surface: "#60a5fa", earthworks: "#fba624", road: "#22d3ee", other: "#f85252",
};
export const CONF_CLS: Record<Confidence, string> = {
  high: "border-ok/40 bg-ok/10 text-ok",
  medium: "border-risk-mid/40 bg-risk-mid/10 text-risk-mid",
  uncertain: "border-line-strong/25 bg-bg3 text-fg2",
};

export const CAT: Record<Category, { label: string; hex: string; ref: string; out: string }> = {
  supported_detections: { label: "Supported detections", hex: "#34d399", ref: "construction_change", out: "requires_review" },
  false_positives: { label: "False positives", hex: "#f85252", ref: "unchanged", out: "requires_review" },
  missed_changes: { label: "Missed changes", hex: "#fba624", ref: "construction_change", out: "not flagged" },
  correctly_unchanged: { label: "Correctly unchanged", hex: "#60a5fa", ref: "unchanged", out: "not flagged" },
  uncertain_cases: { label: "Uncertain cases", hex: "#94a3b8", ref: "uncertain", out: "any" },
};
export const CATS = Object.keys(CAT) as Category[];
