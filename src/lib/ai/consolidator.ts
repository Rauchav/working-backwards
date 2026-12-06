import "server-only";
// Consolidator agent: small resumable steps stored in ai_runs.steps. Always starts from the deterministic result,
// so a failed or refused AI step never leaves the Consolidator without a proposal.
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { asData, structuredCall, SYSTEM_RULES } from "./claude";
import { computeDeterministic, loadPhaseData, writeProposals, type PhaseData } from "@/lib/phase-data";
import { blockTasks, buildFindings, gateReadiness, isoDay, mergePressReleases, needsTask, proposeTasks, validDue, validOwner, type BlockSummary, type CRow, type PressV1, type ProposedTask } from "@/lib/consolidate";
import { BLOCK_TYPES, METHOD_KEYS, METHODS, PHASES, onlyMethods, type BlockType, type ConsolidationState } from "@/method/blueprint";
import { blockLines } from "@/lib/block-text";
import type { BlockData } from "@/lib/validation";
import { notify } from "@/lib/notify";
import { mergeDoubtItems, openDoubts, prepDoubts, validDoubtAnswer, type DoubtItem, type DoubtSource } from "@/lib/doubts";

export const STEP_LABELS = [
  "Chequeo determinista",
  "Auditoría de etiquetas y comparación entre participantes",
  "Coherencia comunicado ↔ respuestas",
  "Comunicado consolidado (Fase 1)",
  "Resumen de bloques (dudas → fase y tareas)",
  "Plan por pendiente (medio, responsable, fecha), agenda y puerta",
  "Dudas de la Preparación: ¿ya se pueden responder?",
  "Guardar la propuesta",
];
const DONE = STEP_LABELS.length;
const BATCH = 6;

type State = {
  det?: ReturnType<typeof computeDeterministic>;
  batchesDone?: number;
  coherence?: { press_release_quote: string; answer_quote: string; who: string; note: string }[];
  blocks?: BlockSummary[];
  extra?: { tasks?: ProposedTask[]; agendaOrder?: string[]; gate?: { item: string; status: string; reason: string }[] };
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
const MethodsSchema = z.array(z.enum(METHOD_KEYS));
const METHOD_GUIDE = METHOD_KEYS.map((k) => `${k} = ${METHODS[k].label} (${METHODS[k].help}; ~${METHODS[k].days} días)`).join("; ");
const WrapSchema = z.object({
  tasks: z.array(z.object({
    question_id: z.string(), title: z.string(), detail: z.string(), done_criteria: z.string(),
    methods: MethodsSchema, method_reason: z.string(), suggested_owner: z.string(), suggested_due_date: z.string(),
  })),
  agenda_order: z.array(z.string()),
  gate: z.array(z.object({ item: z.string(), status: z.enum(["listo", "casi", "falta"]), reason: z.string() })),
});

const PR_KEYS = BLOCK_TYPES.press_release.fields!.map((f) => f.key) as [string, ...string[]];
const PressSchema = z.object({
  fields: z.array(z.object({
    key: z.enum(PR_KEYS), text: z.string(), contributors: z.array(z.string()),
    to_validate: z.array(z.object({ claim: z.string(), reason: z.string(), author: z.string(), quote: z.string() })),
  })),
});

const QuotedText = z.object({ text: z.string(), quote: z.string() });
const BlocksSchema = z.object({
  blocks: z.array(z.object({
    block_id: z.string(),
    summary: z.string(),
    coincidences: z.array(QuotedText),
    differences: z.array(QuotedText),
    points: z.array(z.object({
      text: z.string(), why: z.string(), participants: z.array(z.string()), quote: z.string(),
      phase: z.number().int(), task_title: z.string(), task_detail: z.string(), methods: MethodsSchema,
    })),
  })),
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
    if (phase === 1) await pressReleaseV1(db, v, round, data, run.mock, add, fail);
    step = 4;
  } else if (step === 4) {
    const det = state.det!;
    state.blocks = det.blockSummaries;
    const withAnswers = det.blockSummaries.filter((b) => b.responded.length);
    if (withAnswers.length && run.mock) {
      state.blocks = det.blockSummaries.map((b) => ({ ...b, summary: `[simulado] ${b.summary}` }));
    } else if (withAnswers.length) {
      const r = await aiBlockSummaries(phase, data, det.blockSummaries);
      add(r);
      if (r.ok) state.blocks = r.blocks;
      else fail(`resumen de bloques: ${r.error}`);
    }
    step = 5;
  } else if (step === 5) {
    if (!run.mock && data.questions.length) {
      const gates = await db.from("content_gate_items").select("text").eq("version_id", data.versionId).eq("phase_number", phase).order("position");
      const r = await structuredCall({ system: SYSTEM_RULES, user: wrapPrompt(phase, data, state, (gates.data ?? []).map((g) => g.text)), schema: WrapSchema });
      add(r);
      if (r.ok) {
        const ids = new Set(state.det!.rows.filter(needsTask).map((x) => x.question_id));
        const today = new Date();
        state.extra = {
          tasks: r.data.tasks.filter((t) => ids.has(t.question_id) && t.title.trim()).map((t) => {
            const owner = validOwner(t.suggested_owner, data.people); // invalid owner or date: the field is dropped
            return {
              question_id: t.question_id, title: t.title.trim(), detail: t.detail.trim(), done_criteria: t.done_criteria.trim(),
              methods: onlyMethods(t.methods), method_reason: t.method_reason.trim(),
              suggested_owner: owner?.user_id ?? null, suggested_owner_name: owner?.name ?? null, suggested_due_date: validDue(t.suggested_due_date, today),
            };
          }),
          agendaOrder: r.data.agenda_order.filter((id) => ids.has(id)),
          gate: r.data.gate,
        };
      } else fail(`tareas y agenda: ${r.error}`);
    }
    step = 6;
  } else if (step === 6) {
    if (phase >= 1) await answerDoubts(db, v, phase, round, data, state.det!.rows, run.mock, add, fail);
    step = 7;
  } else if (step === 7) {
    const det = state.det!;
    const order = state.extra?.agendaOrder;
    const agenda = order?.length
      ? det.agenda.map((a) => a.key === "diferencias" ? { ...a, items: [...a.items].sort((x, y) => idx(order, x.question_id) - idx(order, y.question_id)) } : a)
      : det.agenda;
    const blocks = state.blocks ?? det.blockSummaries;
    const fallback = proposeTasks(data.questions, det.rows, data.answers, data.people);
    // every pending question keeps a proposal even if Claude skipped it
    const questionTasks = state.extra?.tasks?.length
      ? [...state.extra.tasks, ...fallback.filter((f) => !state.extra!.tasks!.some((t) => t.question_id === f.question_id))]
      : fallback;
    await writeProposals(db, v, phase, round, "claude", {
      ...det, agenda, blockSummaries: blocks, tasks: [...questionTasks, ...blockTasks(blocks)],
      findings: buildFindings(data.questions, det.rows, data.answers, data.people),
      readiness: gateReadiness(det.rows), coherence: state.coherence ?? [],
    });
    if (state.extra?.gate) {
      await db.from("consolidated_docs").update({ data: { status: gateReadiness(det.rows), items: state.extra.gate } })
        .eq("venture_id", v).eq("phase_number", phase).eq("round", round).eq("kind", "gate_readiness");
    }
    await notify.toRole(v, "consolidator", "consolidation_ready", { phase }, `/fase/${phase}/panel`);
    step = DONE;
  }

  const prev = await currentTokens(db, run.id);
  await db.from("ai_runs").update({
    step, status: step >= DONE ? "done" : "running",
    steps: { state, labels: STEP_LABELS }, error: state.errors?.join(" · ") ?? null,
    input_tokens: prev.in + usage.inTok, output_tokens: prev.out + usage.outTok,
    cost_usd: prev.cost + usage.cost, updated_at: new Date().toISOString(),
  }).eq("id", run.id);
  return { done: step >= DONE, step, ...usage, error: state.errors?.at(-1) };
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
        ? `  ${asData("respuesta", `participante="${p.name}" etiqueta=[${a.tag ?? "?"}] texto="${a.body}" fuente="${a.evidence}" dato_pendiente="${a.pending_data}" medios_sugeridos="${(a.methods ?? []).join(",")}"`)}`
        : `  <respuesta>participante="${p.name}" (sin respuesta)</respuesta>`;
    });
    const results = data.taskResults.filter((t) => t.question_id === q.id)
      .map((t) => `  ${asData("resultado_tarea", `tarea="${t.title}" estado=${t.status} criterio="${t.done_criteria ?? ""}" resultado="${t.result_summary ?? ""}" evidencia="${t.evidence ?? ""}"`)}`);
    return `<pregunta id="${q.id}" seccion="${q.section}">${q.prompt}\n${[...rows, ...results].join("\n")}\n</pregunta>`;
  }).join("\n\n");
}

function comparePrompt(data: PhaseData, qs: { id: string }[]) {
  return `Compara las respuestas ciegas de ${data.people.length} participantes para cada pregunta.
Para cada pregunta devuelve:
- status: "coinciden" si dicen lo mismo en sustancia; "difieren" si hay diferencias reales; "nadie_sabe" si nadie lo sabe ([P] o equivalente); "incompleto" si falta alguien.
- difference_kind: "dato" si la diferencia se resuelve averiguando algo, "decision" si el equipo debe elegir, "ninguna" si no difieren.
- candidate_agreement: frase de acuerdo candidato solo si coinciden (si no, cadena vacía).
- summaries: una línea por participante con una cita textual exacta de su respuesta en "quote".
- Si hay <resultado_tarea> (ronda de validación): úsalos. Si con esos resultados y las respuestas la pregunta queda resuelta, usa status "coinciden" y propone el acuerdo candidato apoyado en el resultado; si no, deja la diferencia y se generarán nuevas tareas.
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
    row.difference_kind = row.status === "difieren" && !row.tag_dispute ? (q.difference_kind === "ninguna" ? "dato" : q.difference_kind) : null;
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
  const pending = state.det!.rows.filter(needsTask);
  const rows = pending.map((r) => {
    const q = data.questions.find((x) => x.id === r.question_id)!;
    const mine = data.answers.filter((a) => a.question_id === r.question_id);
    const who = (uid: string) => data.people.find((p) => p.user_id === uid)?.name ?? "Participante";
    const pend = mine.filter((a) => a.pending_data).map((a) => `${who(a.user_id)}: ${a.pending_data}`);
    const meds = mine.flatMap((a) => a.methods ?? []);
    const missing = data.people.filter((p) => !mine.some((a) => a.user_id === p.user_id && a.body.trim())).map((p) => p.name);
    const results = data.taskResults.filter((t) => t.question_id === r.question_id).map((t) => `${t.title} → ${t.result_summary ?? "sin resultado"}`);
    return `- id=${r.question_id} estado=${r.status} pregunta="${q.prompt}" datos_pendientes=${JSON.stringify(pend)} sin_responder=${JSON.stringify(missing)} medios_sugeridos_por_participantes=${JSON.stringify(meds)} resultados_previos=${JSON.stringify(results)}`;
  }).join("\n");
  const diffs = state.det!.rows.filter((r) => r.status === "difieren" && !r.tag_dispute).map((r) => r.question_id);
  return `${PHASES[phase].title}. Hoy es ${isoDay(new Date())}. Participantes activos: ${data.people.map((p) => `"${p.name}"`).join(", ")}.
1) tasks: UNA tarea por cada pendiente de la lista (y solo esos ids). Para cada una:
   - title: accionable ("Averiguar…", "Consultar a…", "Encuestar a…").
   - detail: pasos concretos: qué preguntar o buscar, a quién, cuántos contactos o tamaño de muestra.
   - done_criteria: qué resultado concreto cierra la duda (p. ej. "≥30 respuestas del segmento con el % que paga hoy").
   - methods: el MEJOR medio para confirmar ese dato según el tipo de dato y el costo, de esta lista cerrada: ${METHOD_GUIDE}.
     Los medios sugeridos por los participantes son solo información: elige sin importar lo que se sugirió.
   - method_reason: una línea con por qué ese medio.
   - suggested_owner: nombre EXACTO de un participante activo, según quién tiene los datos o la pericia (quien escribió el dato pendiente suele saber a quién preguntar; si falta su respuesta, esa persona). Reparte la carga: nadie con muchas más tareas que otros.
   - suggested_due_date: fecha tentativa realista para ese medio, formato AAAA-MM-DD, posterior a hoy.
2) agenda_order: estos ids de diferencias ordenados por impacto en la idea (más importante primero): ${JSON.stringify(diffs)}.
3) gate: para cada casilla de la puerta, "listo" / "casi" / "falta" con una razón breve basada en los estados.

Pendientes:
${rows || "(ninguno)"}

Casillas de la puerta:
${gates.map((g) => `- ${g}`).join("\n") || "(sin puerta en esta fase)"}`;
}

/** Phase 1: one consolidated press release proposed from the individual ones. Never overwrites a confirmed v1. */
async function pressReleaseV1(
  db: SupabaseClient, v: string, round: number, data: PhaseData, mock: boolean,
  add: (r: { inTok: number; outTok: number; cost: number }) => void, fail: (m: string) => void,
) {
  const { data: existing } = await db.from("consolidated_docs").select("source").eq("venture_id", v).eq("phase_number", 1).eq("round", round).eq("kind", "press_release_v1").maybeSingle();
  if (existing?.source === "human") return;
  const prBlocks = data.blocks.filter((b) => b.block_type === "press_release").map((b) => b.id);
  const name = (uid: string) => data.people.find((p) => p.user_id === uid)?.name ?? "Participante";
  const prs = data.blockResponses.filter((r) => prBlocks.includes(r.block_id))
    .map((r) => ({ name: name(r.user_id), fields: ((r.data as { fields?: Record<string, string> }).fields ?? {}) }));
  if (!prs.length) return;
  let out: PressV1 = mergePressReleases(PR_KEYS, prs);
  if (!mock) {
    const labels = BLOCK_TYPES.press_release.fields!.map((f) => `${f.key} = ${f.label}`).join("; ");
    const r = await structuredCall({
      system: SYSTEM_RULES, schema: PressSchema, maxTokens: 8000,
      user: `Une los comunicados de prensa individuales en UN comunicado consolidado (propuesta para el Consolidador).
Para cada campo (${labels}):
- text: la mejor versión, en lenguaje del cliente, que recoja lo que comparten los comunicados. No inventes cifras.
- contributors: nombres exactos de quienes aportaron a ese campo.
- to_validate: afirmaciones "por validar": las que solo aparecen en un comunicado o contradicen a otro. Cada una con claim, reason, author (nombre exacto) y quote (cita textual exacta del comunicado de origen).

${prs.map((p) => asData("comunicado", `autor="${p.name}"\n${Object.entries(p.fields).map(([k, t]) => `${k}: ${t}`).join("\n")}`)).join("\n")}`,
    });
    add(r);
    if (r.ok) {
      const names = new Set(prs.map((p) => p.name));
      const texts = prs.map((p) => Object.values(p.fields).join("\n"));
      const ai: PressV1 = { fields: {}, provenance: {} };
      for (const f of r.data.fields) {
        if (!f.text.trim()) continue;
        ai.fields[f.key] = f.text.trim();
        ai.provenance[f.key] = {
          contributors: f.contributors.filter((n) => names.has(n)),
          to_validate: f.to_validate.filter((x) => names.has(x.author) && quoted(x.quote, texts)).map((x) => ({ claim: x.claim, reason: x.reason, who: x.author })),
        };
      }
      if (Object.keys(ai.fields).length) out = ai;
    } else fail(`comunicado consolidado: ${r.error}`);
  }
  await db.from("consolidated_docs").upsert(
    { venture_id: v, phase_number: 1, round, kind: "press_release_v1", data: out, source: "claude", updated_at: new Date().toISOString() },
    { onConflict: "venture_id,phase_number,round,kind" },
  );
}

/** One Claude call that consolidates the phase's blocks; output merged onto the deterministic summaries (quotes verified). */
export async function aiBlockSummaries(phase: number, data: PhaseData, base: BlockSummary[]) {
  const withAnswers = base.filter((b) => b.responded.length);
  const r = await structuredCall({ system: SYSTEM_RULES, user: blocksPrompt(phase, data, withAnswers), schema: BlocksSchema, maxTokens: 12000 });
  return r.ok ? { ...r, blocks: mergeBlocks(base, data, r.data) } : { ...r, blocks: base };
}

function blocksPrompt(phase: number, data: PhaseData, blocks: BlockSummary[]) {
  const name = (uid: string) => data.people.find((p) => p.user_id === uid)?.name ?? "Participante";
  const phases = PHASES.filter((p) => p.number >= 1).map((p) => `Fase ${p.number} (${p.title}): ${p.objective}`).join("\n");
  const body = blocks.map((b) => {
    const def = data.blocks.find((x) => x.id === b.block_id)!;
    const resp = data.blockResponses.filter((r) => r.block_id === b.block_id)
      .map((r) => asData("respuesta", `participante="${name(r.user_id)}"\n${blockLines(def.block_type as BlockType, def.config, r.data as BlockData).join("\n")}`)).join("\n");
    return `<bloque id="${b.block_id}" tipo="${b.block_type}" titulo="${b.title}">\n${resp}\n</bloque>`;
  }).join("\n\n");
  return `Consolida las respuestas de los participantes en cada bloque de "${PHASES[phase].title}".
Para cada bloque devuelve:
- summary: 2 a 4 frases neutrales con lo esencial de lo que respondió el equipo.
- coincidences y differences: cada una con una cita textual exacta ("quote") de alguna respuesta.
- points: SOLO para bloques de tipo "unclear_points" (en los demás, lista vacía). La lista ÚNICA de dudas del equipo: une las que dicen lo mismo y lista en "participants" a todos los que la plantearon (nombres exactos). Para cada duda:
  text (la duda en una frase clara), why (por qué importa, según los participantes), quote (cita exacta de una respuesta),
  phase (número 1 a 5: la fase del método donde se profundiza, según estos objetivos),
  task_title (tarea accionable para aclararla antes o durante la primera reunión, p. ej. "Aclarar…", "Consultar…"), task_detail (qué hay que averiguar y con quién)
  y methods (uno o más medios para obtener la respuesta, de esta lista cerrada: ${METHOD_GUIDE}).

Fases del método:
${phases}

${body}`;
}

function mergeBlocks(base: BlockSummary[], data: PhaseData, out: z.infer<typeof BlocksSchema>): BlockSummary[] {
  return base.map((b) => {
    const ai = out.blocks.find((x) => x.block_id === b.block_id);
    if (!ai) return b;
    const def = data.blocks.find((x) => x.id === b.block_id)!;
    const texts = data.blockResponses.filter((r) => r.block_id === b.block_id)
      .flatMap((r) => blockLines(def.block_type as BlockType, def.config, r.data as BlockData));
    const names = new Set(b.responded);
    const keep = (q: { quote: string }) => quoted(q.quote, texts);
    const points = b.block_type !== "unclear_points" ? [] : ai.points
      .filter((p) => keep(p) && p.text.trim())
      .map((p) => ({
        text: p.text.trim(), why: p.why.trim(), participants: p.participants.filter((n) => names.has(n)),
        phase: p.phase >= 1 && p.phase <= 5 ? p.phase : null, task_title: p.task_title.trim() || `Aclarar: ${p.text.slice(0, 80)}`, task_detail: p.task_detail.trim(), methods: onlyMethods(p.methods),
      }));
    return {
      ...b,
      summary: ai.summary.trim() || b.summary,
      coincidences: ai.coincidences.filter(keep).map((c) => c.text),
      differences: ai.differences.filter(keep).map((c) => c.text),
      // if every AI point lacked a verifiable quote, keep the deterministic list
      points: points.length ? points : b.points,
    };
  });
}

const DoubtsSchema = z.object({ answers: z.array(z.object({ doubt: z.number().int(), answer: z.string(), sources: z.array(z.string()) })) });

/**
 * Doubts of the Preparation that the team's confirmed data already answers: agreements (and this phase's "coinciden"),
 * and finished tasks with their result. Only answers that cite a real source are kept; the Consolidator confirms them.
 */
async function answerDoubts(
  db: SupabaseClient, v: string, phase: number, round: number, data: PhaseData, rows: CRow[], mock: boolean,
  add: (r: { inTok: number; outTok: number; cost: number }) => void, fail: (m: string) => void,
) {
  const [{ data: prep }, { data: done }, { data: agreed }, { data: tasks }, { data: mine }] = await Promise.all([
    db.from("consolidated_docs").select("data").eq("venture_id", v).eq("phase_number", 0).eq("kind", "block_summaries").order("round", { ascending: false }).limit(1).maybeSingle(),
    db.from("consolidated_docs").select("data").eq("venture_id", v).eq("kind", "doubt_answers"),
    db.from("consolidation_rows").select("id, phase_number, agreement, content_questions(prompt)").eq("venture_id", v).lte("phase_number", phase).not("agreement", "is", null),
    db.from("tasks").select("id, title, result_summary").eq("venture_id", v).in("status", ["done", "verified"]).not("result_summary", "is", null),
    db.from("consolidated_docs").select("data").eq("venture_id", v).eq("phase_number", phase).eq("round", round).eq("kind", "doubt_answers").maybeSingle(),
  ]);
  const open = openDoubts(prepDoubts(((prep?.data as { items?: BlockSummary[] })?.items) ?? []), (done ?? []).map((d) => ((d.data as { items?: DoubtItem[] }).items ?? [])));
  if (!open.length) return;
  const prompt = (id: string) => data.questions.find((q) => q.id === id)?.prompt ?? "";
  const src: (DoubtSource & { text: string })[] = [
    ...(agreed ?? []).map((a) => ({ id: `Q-${a.id.slice(0, 8)}`, label: `Fase ${a.phase_number} · ${((a.content_questions as unknown as { prompt: string } | null)?.prompt ?? "").slice(0, 100)}`, text: a.agreement as string })),
    ...rows.filter((r) => r.status === "coinciden" && r.candidate_agreement && !r.tag_dispute)
      .map((r) => ({ id: `C-${r.question_id.slice(0, 8)}`, label: `Fase ${phase} · ${prompt(r.question_id).slice(0, 100)} (todos coinciden)`, text: r.candidate_agreement! })),
    ...(tasks ?? []).map((t) => ({ id: `T-${t.id.slice(0, 8)}`, label: `Tarea · ${t.title.slice(0, 100)}`, text: t.result_summary as string })),
  ];
  if (!src.length) return;
  let proposals: DoubtItem[] = [];
  const item = (i: number, answer: string, sources: DoubtSource[]): DoubtItem => ({
    key: open[i].key, text: open[i].text, raised_by: open[i].raised_by, origin_phase: open[i].origin_phase, answer, sources, status: "proposed", notified: false,
  });
  if (mock) {
    proposals = [item(0, `[simulado] Respuesta de prueba basada en: ${src[0].text.slice(0, 120)}`, [{ id: src[0].id, label: src[0].label }])];
  } else {
    const r = await structuredCall({
      system: SYSTEM_RULES, schema: DoubtsSchema, maxTokens: 6000,
      user: `Al preparar la idea, los socios anotaron dudas. Con los datos que el equipo ya acordó o validó (fuentes), responde SOLO las dudas que esas fuentes responden de forma concreta.
Para cada una: doubt (número de la duda), answer (respuesta concreta en 1 a 3 frases, sin inventar nada que no esté en las fuentes) y sources (ids exactos de las fuentes usadas). Si una duda no se puede responder con las fuentes, no la incluyas.

Dudas abiertas:
${open.map((d, i) => `${i}. ${asData("duda", `${d.text}${d.why ? ` (por qué importa: ${d.why})` : ""}`)}`).join("\n")}

Fuentes:
${src.map((x) => `<fuente id="${x.id}">${asData("dato", `${x.label} — ${x.text}`)}</fuente>`).join("\n")}`,
    });
    add(r);
    if (!r.ok) return fail(`dudas de la Preparación: ${r.error}`);
    proposals = r.data.answers.flatMap((a) => {
      const cited = open[a.doubt] ? validDoubtAnswer(a, src.map(({ id, label }) => ({ id, label }))) : null;
      return cited ? [item(a.doubt, a.answer.trim(), cited)] : [];
    });
  }
  const items = mergeDoubtItems(((mine?.data as { items?: DoubtItem[] })?.items) ?? [], proposals);
  await db.from("consolidated_docs").upsert(
    { venture_id: v, phase_number: phase, round, kind: "doubt_answers", data: { items }, source: "claude", updated_at: new Date().toISOString() },
    { onConflict: "venture_id,phase_number,round,kind" },
  );
}
