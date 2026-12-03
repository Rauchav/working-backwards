// Verifies docs/groupal-default/groupal.pack.json against source/Working_Backwards.docx (removable package).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { parsePack, type Pack } from "@/method/pack";
import { buildPack, rawText } from "./build-pack";

const DIR = join(process.cwd(), "docs/groupal-default");
const FILE = join(DIR, "groupal.pack.json");

describe.skipIf(!existsSync(FILE))("paquete inicial generado desde el .docx", () => {
  let pack: Pack;
  let raw: string;
  beforeAll(async () => {
    raw = await rawText();
    const r = parsePack(JSON.parse(readFileSync(FILE, "utf8")));
    if (!r.ok) throw new Error(r.errors.join("\n"));
    pack = r.pack;
  });
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  const inDoc = (s: string) => norm(raw).includes(norm(s));
  const c = () => pack.content;

  it("el archivo es exactamente lo que genera el .docx (no se editó a mano)", () => {
    expect(JSON.parse(readFileSync(FILE, "utf8"))).toEqual(JSON.parse(JSON.stringify(buildPack(raw))));
  });

  it("53 preguntas, numeradas 1–53, en sus fases y secciones", () => {
    const q = c().questions;
    expect(q).toHaveLength(53);
    expect(q.map((x) => x.code)).toEqual(Array.from({ length: 53 }, (_, i) => String(i + 1)));
    const range = (from: number, to: number) => q.slice(from - 1, to);
    const expectBlock = (from: number, to: number, phase: number, section?: string) => {
      for (const x of range(from, to)) {
        expect(x.phase_number, `pregunta ${x.code}`).toBe(phase);
        if (section) expect(x.section, `pregunta ${x.code}`).toBe(section);
      }
    };
    expectBlock(1, 10, 1);
    expectBlock(11, 15, 2, "A. Oferta y vendedores");
    expectBlock(16, 19, 2, "B. Mecánica del grupo");
    expectBlock(20, 22, 2, "C. Pago, entrega y posventa");
    expectBlock(23, 26, 2, "D. Regulación y cumplimiento");
    expectBlock(27, 28, 2, "E. Capacidades para operar");
    expectBlock(29, 32, 3, "A. Mercado");
    expectBlock(33, 36, 3, "B. Competencia y diferenciación");
    expectBlock(37, 41, 3, "C. Adquisición y recurrencia");
    expectBlock(42, 46, 4, "A. Ingresos y unidad económica");
    expectBlock(47, 47, 4, "B. Contraste del Excel");
    expectBlock(48, 51, 4, "C. Inversión, financiación y escalabilidad");
    expectBlock(52, 53, 4, "D. Riesgos");
  });

  it("las 4 puertas con sus casillas", () => {
    const count = (n: number) => c().gate_items.filter((g) => g.phase_number === n).length;
    expect([1, 2, 3, 4].map(count)).toEqual([6, 6, 5, 6]);
    expect(c().gate_items.some((g) => g.phase_number === 0 || g.phase_number === 5)).toBe(false);
  });

  it("los bloques descritos", () => {
    const b = (phase: number, type: string) => {
      const x = c().blocks.find((y) => y.phase_number === phase && y.block_type === type);
      expect(x, `${type} en fase ${phase}`).toBeDefined();
      return x!.config as { fields?: { label: string }[]; checklist?: string[]; rows?: unknown[]; columns?: { key: string; label: string }[] };
    };
    expect(b(0, "unclear_points").columns?.map((x) => x.label)).toEqual(["Documento y sección", "Qué no queda claro", "Por qué importa para la decisión", "Fase en que se resuelve"]);
    expect(b(1, "press_release").fields).toHaveLength(8);
    expect(b(1, "press_release").checklist).toHaveLength(6);
    b(2, "e2e_flow");
    expect(b(4, "unit_economics").rows).toHaveLength(15);
    expect(b(4, "assumptions").columns?.[0].label).toBe("Supuesto del Excel");
    expect(b(4, "risk_register").columns?.map((x) => x.key)).toContain("mitigation");
    expect(b(5, "press_release").fields?.map((x) => x.label)).toEqual(["Lo que cambiaría del PR", "Por qué"]);
    expect(b(5, "hypotheses").columns?.map((x) => x.label)).toContain("Kill criterion");
    expect(b(5, "backwards_plan").rows).toHaveLength(5);
    expect(b(5, "scorecard").rows).toHaveLength(9);
    expect(b(5, "position").fields).toHaveLength(4);
    expect(c().blocks).toHaveLength(11);
    expect(c().glossary).toHaveLength(12);
  });

  it("todo el texto es literal del documento (sin resumir ni reescribir)", () => {
    const texts = [
      ...c().questions.flatMap((q) => [q.prompt, q.why]),
      ...c().gate_items.map((g) => g.text),
      ...c().phases.flatMap((p) => [p.title, ...p.objective.split("\n\n")]),
      ...c().glossary.flatMap((g) => [g.term, g.definition]),
      ...c().blocks.flatMap((b) => {
        const cfg = b.config as { fields?: { label: string }[]; checklist?: string[]; columns?: { label: string }[]; rows?: (string | Record<string, string>)[] };
        return [
          b.title,
          ...b.instructions.split("\n").filter((l) => l && !l.includes(" = ")), // formulas are LaTeX in the source
          ...(cfg.fields ?? []).map((f) => f.label),
          ...(cfg.checklist ?? []),
          ...(cfg.columns ?? []).map((x) => x.label),
          ...(cfg.rows ?? []).flatMap((r) => (typeof r === "string" ? [r] : Object.values(r))),
        ];
      }),
    ].filter(Boolean);
    const missing = texts.filter((t) => !inDoc(t.replace(/^[^:]+: (?=¿)/, "")) && !inDoc(t));
    expect(missing).toEqual([]);
  });
});
