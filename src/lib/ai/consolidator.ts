import "server-only";
// Consolidator agent: small resumable steps stored in ai_runs.steps. Always starts from the deterministic result,
// so a failed or refused AI step never leaves the Consolidator without a proposal.
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asData, structuredCall, SYSTEM_RULES } from "./claude";
import { computeDeterministic, loadPhaseData, writeProposals, type PhaseData } from "@/lib/phase-data";
import { gateReadiness, type CRow } from "@/lib/consolidate";
import { PHASES, type ConsolidationState } from "@/method/blueprint";
import { notify } from "@/lib/notify";

export const STEP_LABELS = [
  "Chequeo determinista",
  "Auditoría de etiquetas y comparación entre participantes",
  "Coherencia comunicado ↔ respuestas",
  "Tareas, agenda por impacto y preparación de la puerta",
  "Guardar la propuesta",
];
const BATCH = 6;

type State = {
  det?: ReturnType<typeof computeDeterministic>;
  batchesDone?: number;
  coherence?: { press_release_quote: string; answer_quote: string; who: string; note: string }[];
  extra?: { tasks?: { question_id: string; title: string; detail: string }[]; agendaOrder?: string[]; gate?: { item: string; status: string; reason: string }[] };
  errors?: string[];
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const quoted = (quote: string, sources: string[]) => quote.trim().length > 3 && sources.some((s) => norm(s).includes(norm(quote)));

// ───────── schemas ─────────
const CompareSchema = z.object({
  questions: z.array(z.object({
    question_id: z.string(),
    status: z.enum(["coinciden", "difieren", "nadie_sabe", "incompleto"]),
    difference_kind: z.enum(["dato", "decision", "ninguna"]),
    candidate_agreement: z.string(),
    summaries: z.array(z.object({ participant: z.string(), summary: z.string(), quote: z.string() })),
    tag_suggestions: z.array(z.object({ participant: z.string(), suggested_tag: z.enum(["C", "H", "D", "P"]), reason: z.string(), quote: z.string() })),
  })),
});
const CoherenceSchema = z.object({
  contradictions: z.array(z.object({ press_release_quote: z.string(), participant: z.string(), answer_quote: z.string(), note: z.string() })),
});
const WrapSchema = z.object({
  tasks: z.array(z.object({ question_id: z.string(), title: z.string(), detail: z.string() })),
  agenda_order: z.array(z.string()),
  gate: z.array(z.object({ item: z.string(), status: z.enum(["listo", "casi", "falta"]), reason: z.string() })),
});

export type StepOutcome = { done: boolean; step: number; inTok: number; outTok: number; cost: number; error?: string };

/** Runs the next step of `run`. `db` = service-role client (the route already checked the Consolidator role). */
export async function runNextStep(db: SupabaseClient, run: { id: string; venture_id: string; phase_number: number; round: number; step: number; steps: unknown; mock: boolean }): Promise<StepOutcome> {
  const state = ((run.steps as { state?: State })?.state ?? {}) as State;
  const { venture_id: v, phase_number: phase, round } = run;
  const data = await loadPhaseData(db, v, phase, round);
  const usage = { inTok: 0, outTok: 0, cost: 0 };
  const add = (r: { inTok: number; outTok: number; cost: number }) => { usage.inTok += r.inTok; usage.outTok += r.outTok; usage.cost += r.cost; };
  const fail = (msg: string) => { state.errors = [...(state.errors ?? []), msg]; };
  let step = run.step;

  if (step === 0) {
    state.det = computeDeterministic(data, phase);
    await writeProposals(db, v, phase, round, "auto", state.det); // safety net
    step = 1;
  } else if (step === 1) {
    const start = state.batchesDone ?? 0;
    const qs = data.questions.slice(start * BATCH, (start + 1) * BATCH);
    if (qs.length && !run.mock) {
      const r = await structuredCall({ system: SYSTEM_RULES, user: comparePrompt(data, qs), schema: CompareSchema });
      add(r);
      if (r.ok) mergeCompare(state, data, r.data);
      else fail(`comparación lote ${start + 1}: ${r.error}`);
    } else if (qs.length && run.mock) {
      mockCompare(state, qs.map((q) => q.id));
    }
    state.batchesDone = start + 1;
    if (state.batchesDone * BATCH >= data.questions.length) step = 2;
  } else if (step === 2) {
    const sources = await coherenceSources(db, v, phase, data);
    if (!sources) state.coherence = [];
    else if (run.mock) state.coherence = mockCoherence(data);
    else {
      const r = await structuredCall({ system: SYSTEM_RULES, user: sources.prompt, schema: CoherenceSchema });
      add(r);
      if (r.ok) {
        // keep only findings whose both quotes really exist
        state.coherence = r.data.contradictions
          .filter((c) => quoted(c.press_release_quote, sources.pressTexts) && quoted(c.answer_quote, sources.answerTexts))
          .map((c) => ({ press_release_quote: c.press_release_quote, answer_quote: c.answer_quote, who: c.participant, note: c.note }));
      } else fail(`coherencia: ${r.error}`);
    }
    step = 3;
  } else if (step === 3) {
    if (!run.mock) {
      const gates = await db.from("content_gate_items").select("text").eq("version_id", data.versionId).eq("phase_number", phase).order("position");
      const r = await structuredCall({ system: SYSTEM_RULES, user: wrapPrompt(phase, data, state, (gates.data ?? []).map((g) => g.text)), schema: WrapSchema });
      add(r);
      if (r.ok) {
        const ids = new Set(data.questions.map((q) => q.id));
        state.extra = {
          tasks: r.data.tasks.filter((t) => ids.has(t.question_id)),
          agendaOrder: r.data.agenda_order.filter((id) => ids.has(id)),
          gate: r.data.gate,
        };
      } else fail(`tareas y agenda: ${r.error}`);
    }
    step = 4;
  } else if (step === 4) {
    const det = state.det!;
    const order = state.extra?.agendaOrder;
    const agenda = order?.length
      ? det.agenda.map((a) => a.key === "diferencias" ? { ...a, items: [...a.items].sort((x, y) => idx(order, x.question_id) - idx(order, y.question_id)) } : a)
      : det.agenda;
    await writeProposals(db, v, phase, round, "claude", {
      ...det, agenda, tasks: state.extra?.tasks?.length ? state.extra.tasks : det.tasks,
      readiness: gateReadiness(det.rows), coherence: state.coherence ?? [],
    });
    if (state.extra?.gate) {
      await db.from("consolidated_docs").update({ data: { status: gateReadiness(det.rows), items: state.extra.gate } })
        .eq("venture_id", v).eq("phase_number", phase).eq("round", round).eq("kind", "gate_readiness");
    }
    await notify.toRole(v, "consolidator", "consolidation_ready", { phase }, `/fase/${phase}/panel`);
    step = 5;
  }

  const prev = await currentTokens(db, run.id);
  await db.from("ai_runs").update({
    step, status: step >= 5 ? "done" : "running",
    steps: { state, labels: STEP_LABELS }, error: state.errors?.join(" · ") ?? null,
    input_tokens: prev.in + usage.inTok, output_tokens: prev.out + usage.outTok,
    cost_usd: prev.cost + usage.cost, updated_at: new Date().toISOString(),
  }).eq("id", run.id);
  return { done: step >= 5, step, ...usage, error: state.errors?.at(-1) };
}

const idx = (arr: string[], id: string) => { const i = arr.indexOf(id); return i < 0 ? 999 : i; };

async function currentTokens(db: SupabaseClient, id: string) {
  const { data } = await db.from("ai_runs").select("input_tokens, output_tokens, cost_usd").eq("id", id).single();
  return { in: data?.input_tokens ?? 0, out: data?.output_tokens ?? 0, cost: Number(data?.cost_usd ?? 0) };
}

function answersBlock(data: PhaseData, qids: string[]) {
  return data.questions.filter((q) => qids.includes(q.id)).map((q) => {
    const rows = data.people.map((p) => {
      const a = data.answers.find((x) => x.question_id === q.id && x.user_id === p.user_id);
      return a
        ? `  ${asData("respuesta", `participante="${p.name}" etiqueta=[${a.tag ?? "?"}] texto="${a.body}" fuente="${a.evidence}" dato_pendiente="${a.pending_data}"`)}`
        : `  <respuesta>participante="${p.name}" (sin respuesta)</respuesta>`;
    });
    return `<pregunta id="${q.id}" seccion="${q.section}">${q.prompt}\n${rows.join("\n")}\n</pregunta>`;
  }).join("\n\n");
}

function comparePrompt(data: PhaseData, qs: { id: string }[]) {
  return `Compara las respuestas ciegas de ${data.people.length} participantes para cada pregunta.
Para cada pregunta devuelve:
- status: "coinciden" si dicen lo mismo en sustancia; "difieren" si hay diferencias reales; "nadie_sabe" si nadie lo sabe ([P] o equivalente); "incompleto" si falta alguien.
- difference_kind: "dato" si la diferencia se resuelve averiguando algo, "decision" si el equipo debe elegir, "ninguna" si no difieren.
- candidate_agreement: frase de acuerdo candidato solo si coinciden (si no, cadena vacía).
- summaries: una línea por participante con una cita textual exacta de su respuesta en "quote".
- tag_suggestions: solo si la etiqueta parece incorrecta ([C] sin fuente real o con proyección como fuente debe ser [H]; una elección del equipo es [D]; "no sé" es [P]), con cita.

${answersBlock(data, qs.map((q) => q.id))}`;
}

function mergeCompare(state: State, data: PhaseData, out: z.infer<typeof CompareSchema>) {
  const det = state.det!;
  for (const q of out.questions) {
    const row = det.rows.find((r) => r.question_id === q.question_id);
    if (!row) continue;
    const texts = data.answers.filter((a) => a.question_id === q.question_id).map((a) => a.body);
    if (row.status !== "incompleto") row.status = q.status as ConsolidationState; // never hide a missing delivery
    row.difference_kind = row.status === "difieren" ? (q.difference_kind === "ninguna" ? "dato" : q.difference_kind) : null;
    row.candidate_agreement = row.status === "coinciden" && q.candidate_agreement ? q.candidate_agreement : row.candidate_agreement;
    for (const s of q.summaries) {
      const ps = row.person_summaries.find((p) => p.name === s.participant);
      if (ps && quoted(s.quote, texts)) (ps as CRow["person_summaries"][number] & { summary?: string }).summary = s.summary;
    }
    for (const t of q.tag_suggestions) {
      const ps = row.person_summaries.find((p) => p.name === t.participant);
      if (ps && ps.tag !== t.suggested_tag && quoted(t.quote, texts) && !row.suggested_tags.some((x) => x.user_id === ps.user_id))
        row.suggested_tags.push({ user_id: ps.user_id, name: ps.name, from: ps.tag, to: t.suggested_tag, reason: t.reason });
    }
  }
}

function mockCompare(state: State, qids: string[]) {
  for (const r of state.det!.rows.filter((x) => qids.includes(x.question_id))) {
    for (const p of r.person_summaries) (p as { summary?: string }).summary = `[simulado] ${p.text.slice(0, 80)}`;
  }
}

/** Phase 1: each participant's press release vs their answers. Phase 5: press releases of phase 1 vs agreements of phases 2–4. */
async function coherenceSources(db: SupabaseClient, v: string, phase: number, data: PhaseData) {
  if (phase !== 1 && phase !== 5) return null;
  const { data: prBlocks } = await db.from("content_blocks").select("id").eq("version_id", data.versionId).eq("phase_number", 1).eq("block_type", "press_release");
  const { data: prs } = await db.from("block_responses").select("user_id, data").eq("venture_id", v).eq("phase_number", 1).in("block_id", (prBlocks ?? []).map((b) => b.id)).not("submitted_at", "is", null);
  if (phase === 5) {
    const { data: v1 } = await db.from("consolidated_docs").select("data").eq("venture_id", v).eq("phase_number", 1).eq("kind", "press_release_v1").order("round", { ascending: false }).limit(1).maybeSingle();
    if (v1?.data) prs!.splice(0, prs!.length, { user_id: "", data: v1.data });
  }
  if (!prs?.length) return null;
  const name = (uid: string) => (uid ? data.people.find((p) => p.user_id === uid)?.name ?? "Participante" : "Comunicado consolidado v1");
  const prText = (d: { fields?: Record<string, string> }) => Object.values(d?.fields ?? {}).join("\n");
  const pressTexts = prs.map((p) => prText(p.data));
  let answerTexts: string[];
  let body: string;
  if (phase === 1) {
    answerTexts = data.answers.map((a) => a.body);
    body = prs.map((p) => `${asData("comunicado", `autor="${name(p.user_id)}"\n${prText(p.data)}`)}`).join("\n") + "\n\n" + answersBlock(data, data.questions.map((q) => q.id));
  } else {
    const { data: agreements } = await db.from("consolidation_rows").select("phase_number, agreement, content_questions(prompt)").eq("venture_id", v).in("phase_number", [2, 3, 4]).not("agreement", "is", null);
    answerTexts = (agreements ?? []).map((a) => a.agreement as string);
    body = prs.map((p) => asData("comunicado", `autor="${name(p.user_id)}"\n${prText(p.data)}`)).join("\n") + "\n\n" +
      (agreements ?? []).map((a) => asData("respuesta", `participante="Acuerdo Fase ${a.phase_number}" pregunta="${(a.content_questions as unknown as { prompt: string })?.prompt}" texto="${a.agreement}"`)).join("\n");
  }
  return {
    pressTexts, answerTexts,
    prompt: `Busca contradicciones entre los comunicados de prensa y ${phase === 1 ? "las respuestas de la fase" : "los acuerdos de las fases 2 a 4"}.
Cada contradicción necesita dos citas textuales exactas: una del comunicado y otra de la respuesta o acuerdo. Si no hay contradicciones, devuelve una lista vacía.

${body}`,
  };
}

function mockCoherence(data: PhaseData) {
  const a = data.answers[0];
  return a ? [{ press_release_quote: "(simulado)", answer_quote: a.body.slice(0, 60), who: data.people[0]?.name ?? "", note: "[simulado] Ejemplo de contradicción para probar la pantalla." }] : [];
}

function wrapPrompt(phase: number, data: PhaseData, state: State, gates: string[]) {
  const rows = state.det!.rows.map((r) => {
    const q = data.questions.find((x) => x.id === r.question_id)!;
    const pend = data.answers.filter((a) => a.question_id === r.question_id && a.pending_data).map((a) => a.pending_data);
    return `- id=${r.question_id} estado=${r.status} tipo=${r.difference_kind ?? "-"} pregunta="${q.prompt}" datos_pendientes=${JSON.stringify(pend)}`;
  }).join("\n");
  return `${PHASES[phase].title}: ${data.questions.length} preguntas consolidadas.
1) tasks: una tarea por cada pregunta "nadie_sabe" o diferencia de tipo "dato": título accionable ("Averiguar…", "Consultar…") y detalle con los datos pendientes. SIN responsable: lo asigna el equipo.
2) agenda_order: ids de las preguntas "difieren" ordenadas por impacto en la idea (más importante primero).
3) gate: para cada casilla de la puerta, "listo" / "casi" / "falta" con una razón breve basada en los estados.

Preguntas:
${rows}

Casillas de la puerta:
${gates.map((g) => `- ${g}`).join("\n") || "(sin puerta en esta fase)"}`;
}
