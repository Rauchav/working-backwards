import { describe, expect, it } from "vitest";
import { meetingWarning, suggestSchedule, validateNextPhase, validateRound, validateSchedule } from "@/lib/schedule";
import { taskDoneError } from "@/lib/validation";
import { whatNow, type WhatNowInput } from "@/lib/what-now";

describe("calendario", () => {
  it("la sugerencia cumple las reglas", () => {
    expect(validateSchedule(suggestSchedule(new Date("2027-01-04T09:00:00Z"), 1, 19))).toEqual([]);
  });
  it("exige ≥48 h entre entrega y reunión y fases en orden", () => {
    const rows = suggestSchedule(new Date("2027-01-04T09:00:00Z"));
    rows[1].due_at = new Date(Date.parse(rows[1].meeting_at) - 47 * 3600_000).toISOString();
    rows[2].due_at = rows[0].due_at;
    const errors = validateSchedule(rows);
    expect(errors.some((e) => e.startsWith("Fase 1") && e.includes("48 h"))).toBe(true);
    expect(errors.some((e) => e.startsWith("Fase 2") && e.includes("reunión de la fase anterior"))).toBe(true);
  });
  it("progresivo: solo la fase actual es obligatoria; las demás pueden quedar vacías", () => {
    const rows = suggestSchedule(new Date("2027-01-04T09:00:00Z")).map((r, i) => (i === 0 ? r : { ...r, opens_at: "", due_at: "", meeting_at: "" }));
    expect(validateSchedule(rows, 0)).toEqual([]);
    expect(validateSchedule(rows, 1)[0]).toMatch(/Fase 1: define/);
    rows[2].due_at = rows[0].due_at; // half-filled
    expect(validateSchedule(rows, 0)[0]).toMatch(/Fase 2: completa/);
  });
  it("cerrar la fase exige fecha límite futura y reunión ≥48 h después", () => {
    const now = Date.parse("2027-01-04T09:00:00Z");
    expect(validateNextPhase("", "", now)[0]).toMatch(/Define/);
    expect(validateNextPhase("2027-01-08T09:00:00Z", "2027-01-09T09:00:00Z", now)[0]).toMatch(/48 h/);
    expect(validateNextPhase("2027-01-08T09:00:00Z", "2027-01-10T19:00:00Z", now)).toEqual([]);
  });
  it("ronda de validación: reunión posterior a la fecha límite", () => {
    const now = Date.parse("2027-01-04T09:00:00Z");
    expect(validateRound("2027-01-06T09:00:00Z", "", now)[0]).toMatch(/reunión de validación/);
    expect(validateRound("2027-01-06T09:00:00Z", "2027-01-05T09:00:00Z", now)[0]).toMatch(/posterior/);
    expect(validateRound("2027-01-03T09:00:00Z", "2027-01-05T09:00:00Z", now)[0]).toMatch(/futura/);
    expect(validateRound("2027-01-06T09:00:00Z", "2027-01-08T09:00:00Z", now)).toEqual([]);
  });
  it("avisa si la siguiente reunión no queda ≥24 h después de la última tarea", () => {
    expect(meetingWarning("2027-01-10T12:00:00", ["2027-01-08", "2027-01-10", null])).toMatch(/2027-01-10/);
    expect(meetingWarning("2027-01-12T10:00:00", ["2027-01-08", "2027-01-10"])).toBeNull();
    expect(meetingWarning("2027-01-12T10:00:00", [])).toBeNull();
  });
  it("una tarea hecha exige resultado y evidencia", () => {
    expect(taskDoneError({ evidence_url: "https://x" })).toMatch(/resultado/);
    expect(taskDoneError({ result_summary: "32 de 40 pagan hoy" })).toMatch(/evidencia/);
    expect(taskDoneError({ result_summary: "32 de 40 pagan hoy", evidence_path: "a/b.pdf" })).toBeNull();
  });
});

describe("¿Qué hago ahora?", () => {
  const base: WhatNowInput = {
    ventureId: "v", ideaName: "Idea", joinCode: "ABC", isOwner: false, memberStatus: "active", role: "partner",
    committed: true, decision: null, committedCount: 3, minCommitted: 3, pendingApprovals: 0, scheduleSet: true,
    phase: { number: 1, status: "open", round: 1 }, submitted: false, votedGate: false,
  };
  it("cada rol ve instrucciones distintas con la matriz publicada", () => {
    const published = { ...base, phase: { number: 1, status: "published", round: 1 } };
    const titles = (["consolidator", "facilitator", "partner"] as const).map((role) => whatNow({ ...published, role }).title);
    expect(new Set(titles).size).toBe(3);
  });
  it("sin compromiso, primero la bienvenida", () => {
    expect(whatNow({ ...base, committed: false }).action?.href).toBe("/i/v/bienvenida");
  });
  it("fase abierta sin enviar: responder; Fase 1 pide el comunicado primero", () => {
    const c = whatNow(base);
    expect(c.action?.href).toBe("/i/v/fase/1");
    expect(c.steps.join()).toMatch(/comunicado/);
  });
  it("el Consolidador ve qué falta para abrir", () => {
    const c = whatNow({ ...base, role: "consolidator", phase: { number: 0, status: "locked", round: 1 }, committedCount: 1, pendingApprovals: 2 });
    expect(c.steps.join()).toMatch(/2 pedido/);
    expect(c.steps.join()).toMatch(/1 de 3/);
  });
});
