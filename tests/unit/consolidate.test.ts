import { describe, expect, it } from "vitest";
import { doubtKey, mergeDoubtItems, openDoubts, prepDoubts, validDoubtAnswer, type DoubtItem } from "@/lib/doubts";
import { blockTasks, buildAgenda, buildFindings, consolidateQuestion, gateReadiness, isOpenRow, mergePressReleases, needsTask, proposeTasks, summarizeBlocks, validDue, validOwner, type CAnswer } from "@/lib/consolidate";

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
  it("Difieren: decisión si todo es [D], dato si nadie dijo [D]", () => {
    expect(consolidateQuestion(q, people, [ans("a", "A", "D"), ans("b", "B", "D"), ans("c", "C", "D")]).difference_kind).toBe("decision");
    expect(consolidateQuestion(q, people, [ans("a", "A", "H"), ans("b", "B", "C", { evidence: "x" }), ans("c", "C", "P")]).difference_kind).toBe("dato");
  });
  it("etiquetas mezcladas ([D] con [C]/[H]/[P]) = clasificación en disputa, sin tipo hasta la reunión", () => {
    const r = consolidateQuestion(q, people, [ans("a", "A", "H"), ans("b", "B", "D"), ans("c", "C", "D")]);
    expect(r.tag_dispute).toBe(true);
    expect(r.difference_kind).toBeNull();
    expect(consolidateQuestion(q, people, [ans("a", "A", "D"), ans("b", "B", "D"), ans("c", "C", "D")]).tag_dispute).toBe(false);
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
    expect(ag[1].key).toBe("disputa"); // disputed classification goes first, right after reading
    expect(ag.find((x) => x.key === "disputa")!.items.map((i) => i.question_id)).toEqual(["q1"]);
    expect(ag.find((x) => x.key === "diferencias")!.items).toEqual([]);
    expect(ag.find((x) => x.key === "nadie_sabe")!.items.map((i) => i.question_id)).toEqual(["q2"]);
    expect(buildAgenda(5, qs, rows).reduce((m, x) => m + x.minutes, 0)).toBe(150);
  });
  it("propone tareas para lo que se averigua; la disputa sin resolver no genera tarea", () => {
    const t = proposeTasks(qs, rows, a2, people, new Date("2027-01-04T12:00:00Z"));
    expect(t.map((x) => x.question_id)).toEqual(["q2"]);
    expect(t[0].detail).toMatch(/Consultar/);
    expect(t[0].suggested_due_date).toBe("2027-01-11");
    expect(t[0].suggested_owner).toBe("a");
    expect(t[0].done_criteria).toBeTruthy();
    // the meeting turns the disputed one into data: now it gets its task
    expect(proposeTasks(qs, [{ ...rows[0], dispute_resolution: "dato" }, rows[1]], a2, people).map((x) => x.question_id)).toEqual(["q1", "q2"]);
  });
  it("todo [D] no genera tarea (queda para acuerdo); incompleto sí, para quien falta", () => {
    const allD = consolidateQuestion(q, people, [ans("a", "A", "D"), ans("b", "B", "D"), ans("c", "C", "D")]);
    expect(needsTask(allD)).toBe(false);
    const inc = consolidateQuestion(q, people, [ans("a", "A", "H"), ans("b", "B", "H")]);
    const [t] = proposeTasks([q], [inc], [ans("a", "A", "H"), ans("b", "B", "H")], people);
    expect(t.title).toMatch(/^Completar respuesta/);
    expect(t.suggested_owner).toBe("c");
  });
  it("reparte la carga entre responsables", () => {
    const qs3 = ["x1", "x2", "x3"].map((id) => ({ id, prompt: id, section: "" }));
    const as3 = qs3.flatMap((qq) => people.map((p) => ({ ...ans(p.user_id, "No sé", "P"), question_id: qq.id })));
    const owners = proposeTasks(qs3, qs3.map((qq) => consolidateQuestion(qq, people, as3)), as3, people).map((t) => t.suggested_owner);
    expect(new Set(owners).size).toBe(3);
  });
  it("las tareas llevan los medios sugeridos, el más votado primero", () => {
    const withM = a2.map((x, i) => ({ ...x, methods: (i === 0 ? ["research_ia"] : ["encuesta", "research_ia"]) as CAnswer["methods"] }));
    const t = proposeTasks(qs, rows, withM);
    expect(t[0].methods).toEqual(["research_ia", "encuesta"]);
  });
  it("valida responsable y fecha de Claude", () => {
    const today = new Date("2027-01-04T12:00:00Z");
    expect(validOwner("ana", people)?.user_id).toBe("a");
    expect(validOwner("Pedro", people)).toBeNull();
    expect(validDue("2027-01-10", today)).toBe("2027-01-10");
    expect(validDue("2026-12-31", today)).toBeNull();
    expect(validDue("2027-06-30", today)).toBeNull();
    expect(validDue("mañana", today)).toBeNull();
  });
  it("acuerdos, desacuerdos y desconocimiento con quién no sabe", () => {
    const f = buildFindings(qs, rows, [ans("a", "A", "H"), ans("b", "B", "D"), ans("c", "C", "C", { evidence: "x" }), ...a2], people);
    expect(f.disagreements[0]).toMatchObject({ question_id: "q1", kind: "disputa" });
    expect(f.unknowns.find((u) => u.question_id === "q2")!.who).toEqual(["Ana", "Beto", "Ceci"]);
  });
  it("contador de pendientes de la ronda", () => {
    expect(isOpenRow({ status: "coinciden", difference_kind: null })).toBe(false);
    expect(isOpenRow({ status: "difieren", difference_kind: "dato" })).toBe(true);
    expect(isOpenRow({ status: "difieren", difference_kind: "dato", agreement: "Acordado" })).toBe(false);
    expect(isOpenRow({ status: "coinciden", difference_kind: null, tag_dispute: true })).toBe(true);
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

describe("comunicado consolidado sin IA", () => {
  it("toma el texto más completo, registra quién aportó y marca por validar lo que solo dice uno", () => {
    const r = mergePressReleases(["headline", "problem"], [
      { name: "Ana", fields: { headline: "Compra en grupo", problem: "Precios altos" } },
      { name: "Beto", fields: { headline: "Compra en grupo y ahorra" } },
    ]);
    expect(r.fields.headline).toBe("Compra en grupo y ahorra");
    expect(r.provenance.headline.contributors).toEqual(["Ana", "Beto"]);
    expect(r.provenance.problem.to_validate[0]).toMatchObject({ who: "Ana" });
  });
});

describe("dudas de la Preparación", () => {
  const sum = [{ block_id: "b", title: "Puntos", block_type: "unclear_points", responded: [], summary: "", coincidences: [], differences: [],
    points: [
      { text: "¿Cómo se cobra?", why: "ingresos", participants: ["Ana"], phase: 2, task_title: "", task_detail: "", methods: [] },
      { text: "¿Quién entrega?", why: "", participants: ["Beto", "Ceci"], phase: null, task_title: "", task_detail: "", methods: [] },
    ] }];
  const item = (key: string, status: DoubtItem["status"]): DoubtItem => ({ key, text: key, raised_by: [], origin_phase: null, answer: "x", sources: [], status, notified: false });
  it("una duda deja de estar abierta solo con una respuesta confirmada", () => {
    const all = prepDoubts(sum);
    expect(all.map((d) => d.raised_by)).toEqual([["Ana"], ["Beto", "Ceci"]]);
    expect(openDoubts(all, [[item(doubtKey("¿Cómo se cobra?"), "confirmed")], [item(doubtKey("¿Quién entrega?"), "discarded")]]).map((d) => d.text)).toEqual(["¿Quién entrega?"]);
  });
  it("reconsolidar no pisa lo confirmado ni lo descartado", () => {
    const merged = mergeDoubtItems([item("a", "confirmed"), item("b", "proposed"), item("c", "discarded")], [item("a", "proposed"), item("b", "proposed"), item("d", "proposed")]);
    expect(merged.map((i) => `${i.key}:${i.status}`)).toEqual(["a:confirmed", "c:discarded", "b:proposed", "d:proposed"]);
  });
  it("solo se acepta una respuesta que cita una fuente real", () => {
    const src = [{ id: "Q-1", label: "Fase 1 · cliente" }];
    expect(validDoubtAnswer({ answer: "Comisión del 5 %", sources: ["Q-1", "X"] }, src)).toEqual(src);
    expect(validDoubtAnswer({ answer: "Comisión del 5 %", sources: ["X"] }, src)).toBeNull();
    expect(validDoubtAnswer({ answer: " ", sources: ["Q-1"] }, src)).toBeNull();
  });
});
