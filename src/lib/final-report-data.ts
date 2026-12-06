// Final report types and the citation filter (pure: unit-tested). Whatever cannot be cited is dropped.
export type Source = { id: string; label: string; text: string };
export type DoubtSummary = { text: string; raised_by: string[]; answer: string | null; phase: number | null };
export type Dossier = { sources: Source[]; press: Record<string, string>; pressConfirmed: boolean; doubts?: DoubtSummary[] };
type Cited = { text: string; sources: string[] };
export type Verdict = "confirmado" | "solo_hipotesis" | "sin_dato";
export type FinalReport = {
  generated_at: string; mock: boolean;
  claims: { field: string; quote: string; verdict: Verdict; realistic: "si" | "dudoso" | "no"; comment: string; sources: string[] }[];
  risks: Cited[]; assumptions: Cited[];
  recommendation: { decision: "GO" | "AJUSTAR" | "NO-GO"; summary: string };
  deliberation: { pros: Cited[]; cons: Cited[]; weighs_most: Cited };
  adjust: { change: Cited[]; validate: Cited[] };
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function filterReport(d: Dossier, r: FinalReport): FinalReport {
  const ids = new Set(d.sources.map((s) => s.id));
  const valid = (xs: string[]) => [...new Set(xs.filter((x) => ids.has(x)))];
  const cited = (xs: Cited[]) => xs.map((x) => ({ text: x.text.trim(), sources: valid(x.sources) })).filter((x) => x.text && x.sources.length);
  const press = norm(Object.values(d.press).join("\n"));
  return {
    ...r,
    // a claim must quote the press release v1; unless it is "sin dato", it must also cite the process
    claims: r.claims
      .map((c) => ({ ...c, sources: valid(c.sources) }))
      .filter((c) => c.quote.trim().length > 3 && press.includes(norm(c.quote)) && (c.verdict === "sin_dato" || c.sources.length > 0)),
    risks: cited(r.risks), assumptions: cited(r.assumptions),
    deliberation: {
      pros: cited(r.deliberation.pros), cons: cited(r.deliberation.cons),
      weighs_most: { text: r.deliberation.weighs_most.text.trim(), sources: valid(r.deliberation.weighs_most.sources) },
    },
    adjust: r.recommendation.decision === "AJUSTAR" ? { change: cited(r.adjust.change), validate: cited(r.adjust.validate) } : { change: [], validate: [] },
  };
}

/** Labels for citing in the page/print: "Fase 2 · pregunta…" or "Tarea · …". */
export const sourceLabel = (d: { sources: Source[] } | undefined, id: string) => d?.sources.find((s) => s.id === id)?.label ?? id;
