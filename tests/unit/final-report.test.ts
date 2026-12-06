import { describe, expect, it } from "vitest";
import { filterReport, type Dossier, type FinalReport } from "@/lib/final-report-data";

const d: Dossier = {
  sources: [{ id: "Q-1", label: "Fase 1 · cliente", text: "acuerdo" }, { id: "T-1", label: "Tarea · encuesta", text: "hecha" }],
  press: { headline: "Ahorra comprando en grupo", problem: "Los precios online son altos." },
  pressConfirmed: true,
};
const base: FinalReport = {
  generated_at: "", mock: false,
  claims: [
    { field: "headline", quote: "Ahorra comprando en grupo", verdict: "confirmado", realistic: "si", comment: "", sources: ["T-1", "X-9"] },
    { field: "problem", quote: "Los precios online son altos.", verdict: "solo_hipotesis", realistic: "dudoso", comment: "", sources: ["X-9"] },
    { field: "problem", quote: "Frase que no está en el comunicado", verdict: "sin_dato", realistic: "no", comment: "", sources: [] },
    { field: "problem", quote: "precios online", verdict: "sin_dato", realistic: "dudoso", comment: "", sources: [] },
  ],
  risks: [{ text: "Riesgo citado", sources: ["Q-1"] }, { text: "Riesgo sin fuente", sources: [] }],
  assumptions: [],
  recommendation: { decision: "GO", summary: "" },
  deliberation: { pros: [{ text: "a", sources: ["nada"] }], cons: [], weighs_most: { text: "x", sources: ["Q-1"] } },
  adjust: { change: [{ text: "c", sources: ["Q-1"] }], validate: [] },
};

describe("informe final: lo que no se puede citar se descarta", () => {
  it("afirmaciones del comunicado y fuentes del proceso", () => {
    const r = filterReport(d, base);
    expect(r.claims.map((c) => c.quote)).toEqual(["Ahorra comprando en grupo", "precios online"]);
    expect(r.claims[0].sources).toEqual(["T-1"]);
    expect(r.risks.map((x) => x.text)).toEqual(["Riesgo citado"]);
    expect(r.deliberation.pros).toEqual([]);
    expect(r.adjust.change).toEqual([]); // only for AJUSTAR
    expect(filterReport(d, { ...base, recommendation: { decision: "AJUSTAR", summary: "" } }).adjust.change).toHaveLength(1);
  });
});
