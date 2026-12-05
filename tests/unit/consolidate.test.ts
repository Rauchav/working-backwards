import { describe, expect, it } from "vitest";
import { blockTasks, buildAgenda, consolidateQuestion, gateReadiness, proposeTasks, summarizeBlocks, type CAnswer } from "@/lib/consolidate";

const people = [{ user_id: "a", name: "Ana" }, { user_id: "b", name: "Beto" }, { user_id: "c", name: "Ceci" }];
const q = { id: "q1", prompt: "¿Quién es el cliente?", section: "Cliente" };
const ans = (user_id: string, body: string, tag: CAnswer["tag"], extra: Partial<CAnswer> = {}): CAnswer =>
  ({ question_id: "q1", user_id, body, tag, evidence: "", pending_data: tag === "H" || tag === "P" ? "dato" : "", ...extra });

describe("estados por pregunta", () => {
  it("Coinciden si el texto es el mismo (ignora mayúsculas, tildes y puntuación)", () => {
    const r = consolidateQuestion(q, people, [ans("a", "Pymes de la ciudad.", "D"), ans("b", "pymes de la ciudad", "D"), ans("c", "PYMES de la Ciudad", "D")]);
    expect(r.status).toBe("coinciden");
    expect(r.candidate_agreement).toBe("Pymes de la ciudad.");
  });
  it("Difieren: decisión si todo es [D], dato si no", () => {
    expect(consolidateQuestion(q, people, [ans("a", "A", "D"), ans("b", "B", "D"), ans("c", "C", "D")]).difference_kind).toBe("decision");
    expect(consolidateQuestion(q, people, [ans("a", "A", "H"), ans("b", "B", "D"), ans("c", "C", "D")]).difference_kind).toBe("dato");
  });
  it("Nadie sabe si todos responden [P]; Incompleto si falta alguien", () => {
    expect(consolidateQuestion(q, people, people.map((p) => ans(p.user_id, "No sé", "P"))).status).toBe("nadie_sabe");
    expect(consolidateQuestion(q, people, [ans("a", "x", "D")]).status).toBe("incompleto");
  });
  it("alertas de calidad y sugerencia de etiqueta para proyecciones con [C]", () => {
    const r = consolidateQuestion(q, people, [ans("a", "Ticket de 25", "C", { evidence: "modelo financiero" }), ans("b", "x", "D"), ans("c", "y", "D")]);
    expect(r.quality_alerts.length).toBeGreaterThanOrEqual(2);
    expect(r.suggested_tags[0]).toMatchObject({ user_id: "a", to: "H" });
  });
});

describe("agenda, tareas y puerta", () => {
  const qs = [q, { id: "q2", prompt: "¿Precio?", section: "Oferta" }];
  const a2 = [...people.map((p) => ans(p.user_id, "No sé", "P")).map((x) => ({ ...x, question_id: "q2", pending_data: "Consultar" }))];
  const rows = [
    consolidateQuestion(q, people, [ans("a", "A", "H"), ans("b", "B", "D"), ans("c", "C", "C", { evidence: "x" })]),
    consolidateQuestion(qs[1], people, a2),
  ];
  it("agenda de 90 min con diferencias y nadie sabe", () => {
    const ag = buildAgenda(1, qs, rows);
    expect(ag.reduce((m, x) => m + x.minutes, 0)).toBe(90);
    expect(ag.find((x) => x.key === "diferencias")!.items.map((i) => i.question_id)).toEqual(["q1"]);
    expect(ag.find((x) => x.key === "nadie_sabe")!.items.map((i) => i.question_id)).toEqual(["q2"]);
    expect(buildAgenda(5, qs, rows).reduce((m, x) => m + x.minutes, 0)).toBe(150);
  });
  it("propone tareas para lo que se averigua", () => {
    const t = proposeTasks(qs, rows, a2);
    expect(t.map((x) => x.question_id)).toEqual(["q1", "q2"]);
    expect(t[1].detail).toMatch(/Consultar/);
  });
  it("las tareas llevan los medios sugeridos, el más votado primero", () => {
    const withM = a2.map((x, i) => ({ ...x, methods: (i === 0 ? ["research_ia"] : ["encuesta", "research_ia"]) as CAnswer["methods"] }));
    const t = proposeTasks(qs, rows, withM);
    expect(t[1].methods).toEqual(["research_ia", "encuesta"]);
    expect(t[0].methods).toEqual([]);
  });
  it("preparación de la puerta", () => {
    expect(gateReadiness(rows)).toBe("falta");
    expect(gateReadiness([])).toBe("listo");
  });
});


describe("bloques: puntos no claros", () => {
  const blocks = [{ id: "b1", block_type: "unclear_points", title: "Puntos no claros", config: {} }];
  const responses = [
    { block_id: "b1", user_id: "a", data: { rows: [{ unclear: "Cómo se cobra la comisión", why: "Define ingresos" }, { unclear: "", why: "" }] } },
    { block_id: "b1", user_id: "b", data: { rows: [{ unclear: "Quién entrega", why: "", phase: "2" }] } },
  ];
  it("un punto por fila con quién lo planteó, y una tarea por punto", () => {
    const [s] = summarizeBlocks(blocks, responses, people);
    expect(s.responded).toEqual(["Ana", "Beto"]);
    expect(s.points.map((p) => [p.text, p.participants[0], p.phase])).toEqual([["Cómo se cobra la comisión", "Ana", null], ["Quién entrega", "Beto", 2]]);
    const t = blockTasks([s]);
    expect(t[0].title).toBe("Aclarar: Cómo se cobra la comisión");
    expect(t[1].detail).toMatch(/Fase 2/);
    expect(t.every((x) => x.question_id === "")).toBe(true);
    expect(t[0].methods).toEqual([]);
  });
  it("otros bloques: solo resumen, sin puntos", () => {
    const [s] = summarizeBlocks([{ ...blocks[0], block_type: "press_release" }], [], people);
    expect(s.points).toEqual([]);
    expect(s.summary).toMatch(/0 de 3/);
  });
});
