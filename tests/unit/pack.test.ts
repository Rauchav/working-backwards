import { describe, expect, it } from "vitest";
import { PHASES } from "@/method/blueprint";
import { parsePack } from "@/method/pack";
import { buildTemplateContent } from "@/method/template-content";

const pack = (content = buildTemplateContent({ name: "Idea X", unit_variables: "Ticket\nMargen" })) => ({
  format: "working-backwards.pack",
  schema_version: 1,
  venture: { name: "Idea X" },
  content,
});

describe("paquetes de contenido", () => {
  it("el contenido de plantilla es un paquete válido y respeta los rangos del método", () => {
    const r = parsePack(pack());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (const p of PHASES) {
      const n = r.pack.content.questions.filter((q) => q.phase_number === p.number).length;
      expect(n, p.title).toBeGreaterThanOrEqual(Math.min(p.questionRange[0], 3));
      expect(n, p.title).toBeLessThanOrEqual(p.questionRange[1]);
    }
    expect(r.pack.content.questions.every((q) => !q.prompt.includes("{N}"))).toBe(true);
    expect(r.pack.content.blocks.find((b) => b.block_type === "unit_economics")?.config).toEqual({ rows: ["Ticket", "Margen"] });
  });

  it("rechaza formato, tipos de bloque y fases faltantes con mensajes legibles", () => {
    expect(parsePack({ ...pack(), format: "otro" }).ok).toBe(false);
    const c = buildTemplateContent({ name: "X" });
    const bad = parsePack(pack({ ...c, blocks: [{ ...c.blocks[0], block_type: "inventado" as never }] }));
    expect(bad.ok).toBe(false);
    const missing = parsePack(pack({ ...c, phases: c.phases.filter((p) => p.phase_number !== 3) }));
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors.join()).toMatch(/falta la fase 3/);
  });
});
