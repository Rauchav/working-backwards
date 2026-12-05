import { describe, expect, it } from "vitest";
import { numbersWithoutUnit, validateAnswer, validateBlock } from "@/lib/validation";

const a = (o: Partial<Parameters<typeof validateAnswer>[0]>) =>
  validateAnswer({ body: "Respuesta", tag: "D", evidence: "", pending_data: "", ...o });

describe("validaciones de respuestas", () => {
  it("nada vacío y etiqueta obligatoria", () => {
    expect(a({ body: "  " }).errors.join()).toMatch(/vacía/);
    expect(a({ tag: null }).errors.join()).toMatch(/etiqueta/);
    expect(a({}).errors).toEqual([]);
  });
  it("[C] exige fuente real", () => {
    expect(a({ tag: "C", evidence: "" }).errors).toHaveLength(1);
    expect(a({ tag: "C", evidence: "Ninguna" }).errors).toHaveLength(1);
    expect(a({ tag: "C", evidence: "n/a" }).errors).toHaveLength(1);
    expect(a({ tag: "C", evidence: "Registro municipal 2025, enlace" }).errors).toEqual([]);
  });
  it("[C] con proyección o modelo financiero como fuente es error", () => {
    expect(a({ tag: "C", evidence: "Modelo financiero v2" }).errors.join()).toMatch(/\[H\]/);
    expect(a({ tag: "C", evidence: "proyección del Excel" }).errors.join()).toMatch(/proyección/);
  });
  it("[H] y [P] exigen dato pendiente", () => {
    expect(a({ tag: "H" }).errors.join()).toMatch(/dato pendiente/);
    expect(a({ tag: "P" }).errors.join()).toMatch(/dato pendiente/);
    expect(a({ tag: "H", pending_data: "Validar con 10 clientes", methods: ["entrevista"] }).errors).toEqual([]);
  });
  it("[H] y [P] exigen al menos un medio para obtener el dato; [C] y [D] no", () => {
    expect(a({ tag: "P", pending_data: "Consultar" }).errors.join()).toMatch(/medio/);
    expect(a({ tag: "D" }).errors.join()).not.toMatch(/medio/);
  });
  it("advierte cifras sin unidad, moneda o período", () => {
    expect(numbersWithoutUnit("Ticket de 25")).toEqual(["25"]);
    expect(numbersWithoutUnit("25 USD por pedido, 12 % de comisión, USD 300 al mes")).toEqual([]);
    expect(numbersWithoutUnit("En 2026 tendremos 1.200 locales")).toEqual([]);
    expect(numbersWithoutUnit("3 socios y 40")).toEqual(["40"]);
    expect(a({ body: "Ganamos 4500" }).warnings).toHaveLength(1);
  });
});

describe("validaciones de bloques", () => {
  it("scorecard: sin evidencia no hay puntaje alto", () => {
    const rows = [1, 2, 3].map((i) => ({ criterion: `C${i}`, score: "5", evidence: i === 1 ? "" : "entrevistas" }));
    expect(validateBlock("scorecard", { rows }).errors.join()).toMatch(/sin evidencia/);
    rows[0].score = "3";
    expect(validateBlock("scorecard", { rows }).errors).toEqual([]);
  });
  it("comunicado: campos y checklist completos", () => {
    expect(validateBlock("press_release", { fields: { headline: "x" } }).errors.length).toBe(2);
  });
  it("hipótesis: cada una con kill criterion y mínimo de filas", () => {
    expect(validateBlock("hypotheses", { rows: [{ hypothesis: "h", test: "t", kill: "", date: "d" }] }).errors.length).toBe(2);
  });
});
