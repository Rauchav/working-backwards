// Deterministic consolidation (step 1 of the consolidator agent, and the whole job when AI is off).
import { PHASES, onlyMethods, type ConsolidationState, type Method, type Tag } from "@/method/blueprint";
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
  const difference_kind = status !== "difieren" ? null : [...tags].every((t) => t === "D") ? "decision" : "dato";

  return {
    question_id: q.id,
    status,
    person_summaries: mine.map(({ p, a }) => ({ user_id: p.user_id, name: p.name, tag: a?.tag ?? null, text: a ? short(a.body) : "(sin respuesta)" })),
    quality_alerts,
    suggested_tags,
    difference_kind,
    candidate_agreement: status === "coinciden" ? given[0].a!.body : null,
  };
}

export type AgendaEntry = { key: string; label: string; minutes: number; items: { question_id: string; prompt: string; status: ConsolidationState }[] };

/** 90-min agenda (or the final 2.5 h one) with differences ordered by impact: more divergent tags first. */
export function buildAgenda(phase: number, questions: CQuestion[], rows: CRow[]): AgendaEntry[] {
  const byId = Object.fromEntries(questions.map((q) => [q.id, q]));
  const impact = (r: CRow) => new Set(r.person_summaries.map((s) => s.tag)).size * 10 + r.quality_alerts.length;
  const diffs = rows.filter((r) => r.status === "difieren").sort((a, b) => impact(b) - impact(a));
  const unknown = rows.filter((r) => r.status === "nadie_sabe" || r.status === "incompleto");
  const item = (r: CRow) => ({ question_id: r.question_id, prompt: byId[r.question_id]?.prompt ?? "", status: r.status });
  return PHASES[phase].agenda.map((a) => ({
    ...a,
    items: a.key === "diferencias" ? diffs.map(item) : a.key === "nadie_sabe" ? unknown.map(item) : [],
  }));
}

export type ProposedTask = { question_id: string; title: string; detail: string; methods: Method[] };

export function proposeTasks(questions: CQuestion[], rows: CRow[], answers: CAnswer[]): ProposedTask[] {
  return rows
    .filter((r) => r.status === "nadie_sabe" || (r.status === "difieren" && r.difference_kind === "dato"))
    .map((r) => {
      const q = questions.find((x) => x.id === r.question_id)!;
      const mine = answers.filter((a) => a.question_id === r.question_id);
      const pend = [...new Set(mine.filter((a) => a.pending_data.trim()).map((a) => a.pending_data.trim()))];
      return {
        question_id: r.question_id, title: `Averiguar: ${short(q.prompt, 90)}`, detail: pend.length ? `Datos pendientes: ${pend.join(" · ")}` : "",
        methods: methodsByVotes(mine.map((a) => a.methods ?? [])),
      };
    });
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

export const blockTasks = (summaries: BlockSummary[]): ProposedTask[] =>
  summaries.flatMap((s) => s.points.map((p) => ({
    question_id: "",
    title: p.task_title,
    methods: p.methods ?? [],
    detail: [p.task_detail, p.phase ? `Se profundiza en la Fase ${p.phase}.` : "", `Anotado por: ${p.participants.join(", ")}.`].filter(Boolean).join(" "),
  })));
