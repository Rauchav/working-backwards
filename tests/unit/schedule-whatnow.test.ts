import { describe, expect, it } from "vitest";
import { suggestSchedule, validateSchedule } from "@/lib/schedule";
import { whatNow, type WhatNowInput } from "@/lib/what-now";

describe("calendario", () => {
  it("la sugerencia cumple las reglas", () => {
    expect(validateSchedule(suggestSchedule(new Date("2027-01-04T09:00:00Z"), 1, 19))).toEqual([]);
  });
  it("exige ≥48 h entre entrega y reunión y fases en orden", () => {
    const rows = suggestSchedule(new Date("2027-01-04T09:00:00Z"));
    rows[1].due_at = new Date(Date.parse(rows[1].meeting_at) - 47 * 3600_000).toISOString();
    rows[2].opens_at = rows[0].opens_at;
    const errors = validateSchedule(rows);
    expect(errors.some((e) => e.startsWith("Fase 1") && e.includes("48 h"))).toBe(true);
    expect(errors.some((e) => e.startsWith("Fase 2") && e.includes("después"))).toBe(true);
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
