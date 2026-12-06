// Deterministic consolidation (step 1 of the consolidator agent, and the whole job when AI is off).
import { METHODS, PHASES, onlyMethods, type ConsolidationState, type Method, type Tag } from "@/method/blueprint";
import { validateAnswer } from "@/lib/validation";

export type CQuestion = { id: string; prompt: string; section: string };
export type CAnswer = { question_id: string; user_id: string; body: string; tag: Tag | null; evidence: string; pending_data: string; methods?: Method[] };
export type CPerson = { user_id: string; name: string };

export type CRow = {
  question_id: string;
  status: ConsolidationState;
  person_summaries: { user_id: string; name: string; tag: Tag | null; text: string }[];
  quality_alerts: { user_id: string; name: string; message: string }[];
  suggested_tags: { user_id: string; name: string; from: Tag | null; to: Tag; reason: string }[];
  difference_kind: "dato" | "decision" | null;
  candidate_agreement: string | null;
  /** some said [D] and others [C]/[H]/[P]: the meeting decides if it stays a decision or becomes data */
  tag_dispute: boolean;
};

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const short = (s: string, n = 280) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

export function consolidateQuestion(q: CQuestion, people: CPerson[], answers: CAnswer[]): CRow {
  const mine = people.map((p) => ({ p, a: answers.find((a) => a.question_id === q.id && a.user_id === p.user_id) }));
  const given = mine.filter((x) => x.a && x.a.body.trim());
  const quality_alerts = given.flatMap(({ p, a }) => {
    const c = validateAnswer(a!);
    return [...c.errors, ...c.warnings].map((message) => ({ user_id: p.user_id, name: p.name, message }));
  });
  const suggested_tags = given.flatMap(({ p, a }) =>
    a!.tag === "C" && /(proyecci|modelo financiero|plan de negocio|forecast|excel)/i.test(a!.evidence)
      ? [{ user_id: p.user_id, name: p.name, from: a!.tag, to: "H" as Tag, reason: "La fuente es una proyección: es hipótesis." }]
      : [],
  );

  let status: ConsolidationState;
  if (given.length < people.length) status = "incompleto";
  else if (given.every(({ a }) => a!.tag === "P")) status = "nadie_sabe";
  else if (new Set(given.map(({ a }) => norm(a!.body))).size === 1) status = "coinciden";
  else status = "difieren";

  const tags = new Set(given.map(({ a }) => a!.tag));
  const tag_dispute = tags.has("D") && [...tags].some((t) => t !== "D");
  const difference_kind = status !== "difieren" || tag_dispute ? null : [...tags].every((t) => t === "D") ? "decision" : "dato";

  return {
    question_id: q.id,
    status,
    person_summaries: mine.map(({ p, a }) => ({ user_id: p.user_id, name: p.name, tag: a?.tag ?? null, text: a ? short(a.body) : "(sin respuesta)" })),
    quality_alerts,
    suggested_tags,
    difference_kind,
    candidate_agreement: status === "coinciden" ? given[0].a!.body : null,
    tag_dispute,
  };
}

export type AgendaEntry = { key: string; label: string; minutes: number; items: { question_id: string; prompt: string; status: ConsolidationState; dispute?: boolean }[] };

/** 90-min agenda (or the final 2.5 h one) with differences ordered by impact: more divergent tags first. */
export function buildAgenda(phase: number, questions: CQuestion[], rows: CRow[]): AgendaEntry[] {
  const byId = Object.fromEntries(questions.map((q) => [q.id, q]));
  const impact = (r: CRow) => new Set(r.person_summaries.map((s) => s.tag)).size * 10 + r.quality_alerts.length;
  const disputed = rows.filter((r) => r.tag_dispute);
  const diffs = rows.filter((r) => r.status === "difieren" && !r.tag_dispute).sort((a, b) => impact(b) - impact(a));
  const unknown = rows.filter((r) => (r.status === "nadie_sabe" || r.status === "incompleto") && !r.tag_dispute);
  const item = (r: CRow) => ({ question_id: r.question_id, prompt: byId[r.question_id]?.prompt ?? "", status: r.status, dispute: r.tag_dispute });
  const items: Record<string, CRow[]> = { disputa: disputed, diferencias: diffs, nadie_sabe: unknown };
  return PHASES[phase].agenda.map((a) => ({ ...a, items: (items[a.key] ?? []).map(item) }));
}

export type ProposedTask = {
  question_id: string; title: string; detail: string; methods: Method[];
  done_criteria?: string; method_reason?: string;
  /** user_id of an active participant; the UI maps it to the member */
  suggested_owner?: string | null; suggested_owner_name?: string | null;
  /** YYYY-MM-DD */
  suggested_due_date?: string | null;
};

type RowLike = { status: ConsolidationState; difference_kind: "dato" | "decision" | null; agreement?: string | null; tag_dispute?: boolean; dispute_resolution?: "dato" | "decision" | null };

/**
 * A question generates a task when nobody knows, when it differs on data, or when an answer is missing.
 * Never when it is a decision (all [D]); a disputed classification only after the meeting turns it into data.
 */
export function needsTask(r: RowLike) {
  if (r.tag_dispute) return r.dispute_resolution === "dato";
  return r.status === "nadie_sabe" || r.status === "incompleto" || (r.status === "difieren" && r.difference_kind === "dato");
}

/** Still pending in the round counter: no agreement yet and not "coinciden", or a classification still disputed. */
export const isOpenRow = (r: RowLike) => (!!r.tag_dispute && !r.dispute_resolution) || (!r.agreement && r.status !== "coinciden");

const DAY = 24 * 3600_000;
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
/** Realistic tentative date for the slowest method of the task. */
export const dueForMethods = (methods: Method[], today: Date) => isoDay(new Date(today.getTime() + Math.max(7, ...methods.map((m) => METHODS[m].days)) * DAY));
/** Claude's date is kept only if it is a real day between today and 90 days ahead. */
export function validDue(d: unknown, today: Date): string | null {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) return null;
  return d >= isoDay(today) && d <= isoDay(new Date(today.getTime() + 90 * DAY)) ? d : null;
}
/** Claude's owner is kept only if it is the exact name of an active participant. */
export const validOwner = (name: unknown, people: CPerson[]) => people.find((p) => typeof name === "string" && p.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? null;

export function proposeTasks(questions: CQuestion[], rows: (CRow & { dispute_resolution?: "dato" | "decision" | null })[], answers: CAnswer[], people: CPerson[] = [], today = new Date()): ProposedTask[] {
  const load = new Map<string, number>(people.map((p) => [p.user_id, 0]));
  return rows.filter(needsTask).map((r) => {
    const q = questions.find((x) => x.id === r.question_id)!;
    const mine = answers.filter((a) => a.question_id === r.question_id);
    const pend = [...new Set(mine.filter((a) => a.pending_data.trim()).map((a) => a.pending_data.trim()))];
    const methods = methodsByVotes(mine.map((a) => a.methods ?? []));
    const missing = people.filter((p) => !mine.some((a) => a.user_id === p.user_id && a.body.trim()));
    // owner: whoever is missing the answer, else the least loaded among those who flagged the pending data
    const pool = r.status === "incompleto" && missing.length ? missing
      : people.filter((p) => mine.some((a) => a.user_id === p.user_id && (a.tag === "P" || a.tag === "H"))).concat(people);
    const owner = pool.length ? pool.reduce((b, p) => ((load.get(p.user_id) ?? 0) < (load.get(b.user_id) ?? 0) ? p : b), pool[0]) : null;
    if (owner) load.set(owner.user_id, (load.get(owner.user_id) ?? 0) + 1);
    const incomplete = r.status === "incompleto";
    return {
      question_id: r.question_id,
      title: incomplete ? `Completar respuesta: ${short(q.prompt, 90)}` : `Averiguar: ${short(q.prompt, 90)}`,
      detail: incomplete ? `Falta la respuesta de: ${missing.map((p) => p.name).join(", ")}.` : pend.length ? `Datos pendientes: ${pend.join(" · ")}` : "",
      methods,
      done_criteria: incomplete ? "Todos los participantes respondieron la pregunta." : "Hay un dato con fuente verificable que responde la pregunta.",
      suggested_owner: owner?.user_id ?? null, suggested_owner_name: owner?.name ?? null,
      suggested_due_date: dueForMethods(methods, today),
    };
  });
}

/** Agreements, disagreements and unknowns (who does not know), for the meeting. */
export type Findings = {
  agreements: { question_id: string; prompt: string; text: string }[];
  disagreements: { question_id: string; prompt: string; kind: "dato" | "decision" | "disputa" | null; positions: string[] }[];
  unknowns: { question_id: string; prompt: string; who: string[]; pending: string[] }[];
};
export function buildFindings(questions: CQuestion[], rows: CRow[], answers: CAnswer[], people: CPerson[]): Findings {
  const prompt = (id: string) => questions.find((q) => q.id === id)?.prompt ?? "";
  return {
    agreements: rows.filter((r) => r.status === "coinciden" && r.candidate_agreement && !r.tag_dispute)
      .map((r) => ({ question_id: r.question_id, prompt: prompt(r.question_id), text: short(r.candidate_agreement!) })),
    disagreements: rows.filter((r) => r.status === "difieren" || r.tag_dispute).map((r) => ({
      question_id: r.question_id, prompt: prompt(r.question_id), kind: r.tag_dispute ? "disputa" : r.difference_kind,
      positions: r.person_summaries.filter((p) => p.tag).map((p) => `${p.name} [${p.tag}]: ${short((p as { summary?: string }).summary ?? p.text, 160)}`),
    })),
    unknowns: rows.flatMap((r) => {
      const mine = answers.filter((a) => a.question_id === r.question_id);
      const who = people.filter((p) => { const a = mine.find((x) => x.user_id === p.user_id); return !a || !a.body.trim() || a.tag === "P"; }).map((p) => p.name);
      const pending = [...new Set(mine.filter((a) => a.tag === "P" && a.pending_data.trim()).map((a) => a.pending_data.trim()))];
      return who.length ? [{ question_id: r.question_id, prompt: prompt(r.question_id), who, pending }] : [];
    }),
  };
}

/** Methods suggested by the participants, most voted first. */
export function methodsByVotes(lists: Method[][]): Method[] {
  const count = new Map<Method, number>();
  for (const m of lists.flatMap((l) => onlyMethods(l))) count.set(m, (count.get(m) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
}

export function gateReadiness(rows: CRow[]): "listo" | "casi" | "falta" {
  const open = rows.filter((r) => r.status !== "coinciden").length;
  return open === 0 ? "listo" : open <= Math.ceil(rows.length / 4) ? "casi" : "falta";
}

export const REVIEW_CHECKLIST = [
  "Alertas de calidad (celdas vacías, [C] sin fuente, cifras sin unidad)",
  "Etiquetas sugeridas",
  "Estado de cada pregunta (Coinciden / Difieren / Nadie sabe)",
  "Contradicciones entre el comunicado y las respuestas",
  "Tareas propuestas",
  "Agenda de la reunión",
];

// ───────── blocks (phases may be only blocks, e.g. the Preparation's table of unclear points) ─────────
export type CBlock = { id: string; block_type: string; title: string; config: Record<string, unknown> };
export type CBlockResponse = { block_id: string; user_id: string; data: Record<string, unknown> };
export type BlockPoint = { text: string; why: string; participants: string[]; phase: number | null; task_title: string; task_detail: string; methods: Method[] };
export type BlockSummary = {
  block_id: string; title: string; block_type: string; responded: string[];
  summary: string; coincidences: string[]; differences: string[]; points: BlockPoint[];
};

const rowsOf = (d: Record<string, unknown> | undefined) => ((d?.rows as Record<string, string>[]) ?? []).filter((r) => Object.values(r).some((v) => String(v ?? "").trim()));

/** Without AI: one point per row of the unclear-points table (no merging, no phase guessing). */
export function summarizeBlocks(blocks: CBlock[], responses: CBlockResponse[], people: CPerson[]): BlockSummary[] {
  const name = (uid: string) => people.find((p) => p.user_id === uid)?.name ?? "Participante";
  return blocks.map((b) => {
    const rs = responses.filter((r) => r.block_id === b.id);
    const points: BlockPoint[] = b.block_type !== "unclear_points" ? [] : rs.flatMap((r) =>
      rowsOf(r.data).filter((row) => String(row.unclear ?? "").trim()).map((row) => {
        const phase = Number(row.phase);
        const text = String(row.unclear).trim();
        return {
          text, why: String(row.why ?? "").trim(), participants: [name(r.user_id)],
          phase: phase >= 1 && phase <= 5 ? phase : null,
          task_title: `Aclarar: ${short(text, 90)}`, task_detail: String(row.why ?? "").trim(), methods: [],
        };
      }),
    );
    return {
      block_id: b.id, title: b.title, block_type: b.block_type, responded: rs.map((r) => name(r.user_id)),
      summary: `${rs.length} de ${people.length} participantes enviaron este bloque.${points.length ? ` ${points.length} puntos anotados.` : ""}`,
      coincidences: [], differences: [], points,
    };
  });
}

export const blockTasks = (summaries: BlockSummary[], today = new Date()): ProposedTask[] =>
  summaries.flatMap((s) => s.points.map((p) => ({
    question_id: "",
    title: p.task_title,
    methods: p.methods ?? [],
    suggested_due_date: dueForMethods(p.methods ?? [], today),
    detail: [p.task_detail, p.phase ? `Se profundiza en la Fase ${p.phase}.` : "", `Anotado por: ${p.participants.join(", ")}.`].filter(Boolean).join(" "),
  })));

// ───────── consolidated press release (phase 1) ─────────
export type PressProvenance = Record<string, { contributors: string[]; to_validate: { claim: string; reason: string; who: string }[] }>;
export type PressV1 = { fields: Record<string, string>; provenance: PressProvenance };

/** Without AI: per field, the most complete text; what only one person wrote is marked "por validar". */
export function mergePressReleases(fieldKeys: string[], prs: { name: string; fields: Record<string, string> }[]): PressV1 {
  const fields: Record<string, string> = {};
  const provenance: PressProvenance = {};
  for (const k of fieldKeys) {
    const by = prs.map((p) => ({ name: p.name, text: String(p.fields?.[k] ?? "").trim() })).filter((x) => x.text);
    if (!by.length) continue;
    const best = by.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    fields[k] = best.text;
    provenance[k] = {
      contributors: by.map((x) => x.name),
      to_validate: prs.length > 1 && by.length === 1 ? [{ claim: short(best.text, 160), reason: "Solo aparece en un comunicado.", who: best.name }] : [],
    };
  }
  return { fields, provenance };
}
