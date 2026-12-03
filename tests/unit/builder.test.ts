import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
import { assemble } from "@/lib/ai/builder";
import { buildTemplateContent } from "@/method/template-content";

describe("Agente Constructor: assemble", () => {
  const t = buildTemplateContent({ name: "Idea" });
  it("sin salida de IA queda la plantilla", () => {
    expect(assemble(t, {})).toEqual(t);
  });
  it("respeta secciones, rango de preguntas y tipos de bloque del método", () => {
    const qs = Array.from({ length: 30 }, (_, i) => ({ section: i % 2 ? "Inventada" : "Cliente", prompt: `Pregunta número ${i}`, why: "w", good_example: "g", bad_example: "b" }));
    const out = assemble(t, { phases: { 1: { questions: qs, gate_items: ["Acuerdo uno", "Acuerdo dos"], table_rows: [{ block_type: "no_existe", rows: ["x"] }] } } });
    const p1 = out.questions.filter((q) => q.phase_number === 1);
    expect(p1).toHaveLength(12); // capped at the method's max for phase 1
    expect(p1.every((q) => ["Cliente", "Problema", "Propuesta de valor", "Otros lados del modelo"].includes(q.section))).toBe(true);
    expect(out.gate_items.filter((g) => g.phase_number === 1).map((g) => g.text)).toEqual(["Acuerdo uno", "Acuerdo dos"]);
    expect(out.blocks).toEqual(t.blocks);
  });
  it("aplica filas de tabla de la IA a la unidad económica", () => {
    const out = assemble(t, { phases: { 4: { questions: [], gate_items: [], table_rows: [{ block_type: "unit_economics", rows: ["Ticket", "Comisión"] }] } } });
    expect(out.blocks.find((b) => b.block_type === "unit_economics")!.config).toEqual({ rows: ["Ticket", "Comisión"] });
    expect(out.questions.filter((q) => q.phase_number === 4)).toEqual(t.questions.filter((q) => q.phase_number === 4));
  });
});
