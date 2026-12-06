// Doubts raised in the Preparation ("puntos no claros"): after each phase's consolidation Claude proposes an answer for the
// ones the team's confirmed data already resolves; the Consolidator confirms; the person who raised it gets an email.
// Stored per phase in consolidated_docs kind "doubt_answers". Pure helpers (unit-tested).
import type { BlockSummary } from "@/lib/consolidate";

export type DoubtSource = { id: string; label: string };
export type DoubtItem = {
  key: string; text: string; raised_by: string[]; origin_phase: number | null;
  answer: string; sources: DoubtSource[];
  status: "proposed" | "confirmed" | "discarded"; notified: boolean;
};
export type Doubt = { key: string; text: string; why: string; raised_by: string[]; origin_phase: number | null };

export const doubtKey = (text: string) =>
  text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim().slice(0, 120);

/** All doubts of the Preparation (its block summary), one per merged point. */
export function prepDoubts(summaries: BlockSummary[]): Doubt[] {
  const seen = new Set<string>();
  return summaries.flatMap((s) => s.points).flatMap((p) => {
    const key = doubtKey(p.text);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{ key, text: p.text, why: p.why, raised_by: p.participants, origin_phase: p.phase }];
  });
}

/** Doubts with no confirmed answer in any phase. */
export const openDoubts = (doubts: Doubt[], answered: DoubtItem[][]) => {
  const done = new Set(answered.flat().filter((i) => i.status === "confirmed").map((i) => i.key));
  return doubts.filter((d) => !done.has(d.key));
};

/** Re-running a consolidation refreshes proposals but never touches what a person confirmed or discarded. */
export function mergeDoubtItems(existing: DoubtItem[], proposals: DoubtItem[]): DoubtItem[] {
  const kept = existing.filter((i) => i.status !== "proposed");
  return [...kept, ...proposals.filter((p) => !kept.some((k) => k.key === p.key))];
}

/** Claude's answer is kept only if it cites at least one real source id. */
export function validDoubtAnswer(a: { answer: string; sources: string[] }, sources: DoubtSource[]): DoubtSource[] | null {
  const cited = [...new Set(a.sources)].map((id) => sources.find((s) => s.id === id)).filter((s): s is DoubtSource => !!s);
  return a.answer.trim() && cited.length ? cited : null;
}
