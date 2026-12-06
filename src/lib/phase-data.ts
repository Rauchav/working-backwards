import { openDoubts, prepDoubts, type DoubtItem } from "@/lib/doubts";
// Loads a phase's questions/answers/participants and writes deterministic consolidation proposals.
import type { SupabaseClient } from "@supabase/supabase-js";
import { blockTasks, buildAgenda, buildFindings, consolidateQuestion, gateReadiness, proposeTasks, REVIEW_CHECKLIST, summarizeBlocks, type BlockSummary, type CAnswer, type CPerson, type CQuestion, type CRow } from "@/lib/consolidate";

export type PhaseData = {
  versionId: string; round: number; questions: CQuestion[]; people: CPerson[]; answers: CAnswer[];
  blocks: { id: string; block_type: string; title: string; config: Record<string, unknown> }[];
  blockResponses: { block_id: string; user_id: string; data: Record<string, unknown> }[];
  /** results of the tasks linked to these questions (validation rounds show and use them) */
  taskResults: TaskResult[];
};
export type TaskResult = { question_id: string; title: string; status: string; result_summary: string | null; evidence: string | null; done_criteria: string | null };

/** Tasks linked to questions, with what they found. */
export async function loadTaskResults(db: SupabaseClient, ventureId: string, questionIds: string[]): Promise<TaskResult[]> {
  if (!questionIds.length) return [];
  const { data } = await db.from("tasks").select("question_id, title, status, result_summary, evidence_url, evidence_path, done_criteria")
    .eq("venture_id", ventureId).in("question_id", questionIds).order("created_at");
  return (data ?? []).map((t) => ({
    question_id: t.question_id as string, title: t.title, status: t.status, result_summary: t.result_summary, done_criteria: t.done_criteria,
    evidence: t.evidence_url ?? (t.evidence_path ? "archivo adjunto" : null),
  }));
}

/** `db` must be able to read the answers (Consolidator while consolidating, members once published, or service role). */
export async function loadPhaseData(db: SupabaseClient, ventureId: string, phase: number, round?: number): Promise<PhaseData> {
  const [{ data: v }, { data: ph }] = await Promise.all([
    db.from("ventures").select("content_version_id").eq("id", ventureId).single(),
    db.from("venture_phases").select("round, round_question_ids").eq("venture_id", ventureId).eq("phase_number", phase).single(),
  ]);
  if (!v || !ph) throw new Error("phase_not_found");
  const r = round ?? ph.round;
  const ids = r === ph.round ? ph.round_question_ids : null;
  const [{ data: qs }, { data: members }, { data: answers }, { data: blocks }, { data: br }] = await Promise.all([
    db.from("content_questions").select("id, prompt, section, position").eq("version_id", v.content_version_id).eq("phase_number", phase).order("position"),
    db.from("venture_members").select("user_id, full_name").eq("venture_id", ventureId).eq("status", "active").not("committed_at", "is", null).order("created_at"),
    db.from("answers").select("question_id, user_id, body, tag, evidence, pending_data, methods, submitted_at").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", r),
    db.from("content_blocks").select("id, block_type, title, config").eq("version_id", v.content_version_id).eq("phase_number", phase).order("position"),
    db.from("block_responses").select("block_id, user_id, data, submitted_at").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", r),
  ]);
  const submitted = (answers ?? []).filter((a) => a.submitted_at); // drafts of non-submitted people never count
  const questions = (qs ?? []).filter((q) => !ids || ids.includes(q.id));
  return {
    versionId: v.content_version_id,
    round: r,
    questions,
    people: (members ?? []).map((m) => ({ user_id: m.user_id, name: m.full_name ?? "Participante" })),
    answers: submitted as CAnswer[],
    blocks: r === 1 ? blocks ?? [] : [],
    blockResponses: (br ?? []).filter((b) => b.submitted_at),
    taskResults: r > 1 ? await loadTaskResults(db, ventureId, questions.map((q) => q.id)) : [],
  };
}

export function computeDeterministic(d: PhaseData, phase: number) {
  const rows: CRow[] = d.questions.map((q) => consolidateQuestion(q, d.people, d.answers));
  const blockSummaries: BlockSummary[] = summarizeBlocks(d.blocks, d.blockResponses, d.people);
  return {
    rows,
    blockSummaries,
    agenda: buildAgenda(phase, d.questions, rows),
    tasks: [...proposeTasks(d.questions, rows, d.answers, d.people), ...blockTasks(blockSummaries)],
    readiness: gateReadiness(rows),
    findings: buildFindings(d.questions, rows, d.answers, d.people),
  };
}

/** Writes proposals (source 'auto' or 'claude'). Never overwrites rows a person already confirmed. */
export async function writeProposals(
  db: SupabaseClient, ventureId: string, phase: number, round: number, source: "auto" | "claude",
  out: ReturnType<typeof computeDeterministic> & { coherence?: unknown[] },
) {
  const { data: confirmed } = await db.from("consolidation_rows").select("question_id").eq("venture_id", ventureId)
    .eq("phase_number", phase).eq("round", round).not("confirmed_by", "is", null);
  const keep = new Set((confirmed ?? []).map((c) => c.question_id));
  const rows = out.rows.filter((r) => !keep.has(r.question_id)).map((r) => ({ ...r, venture_id: ventureId, phase_number: phase, round, source }));
  if (rows.length) {
    const { error } = await db.from("consolidation_rows").upsert(rows, { onConflict: "question_id,round" });
    if (error) throw new Error(error.message);
  }
  const docs = [
    { kind: "agenda", data: { items: out.agenda } },
    { kind: "proposed_tasks", data: { items: out.tasks } },
    { kind: "gate_readiness", data: { status: out.readiness } },
    { kind: "coherence", data: { items: out.coherence ?? [] } },
    { kind: "block_summaries", data: { items: out.blockSummaries } },
    { kind: "findings", data: out.findings },
  ];
  const { data: existing } = await db.from("consolidated_docs").select("kind").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", round).eq("kind", "review_checklist");
  if (!existing?.length) docs.push({ kind: "review_checklist", data: { items: REVIEW_CHECKLIST.map((label) => ({ label, done: false })) } as never });
  const { error } = await db.from("consolidated_docs").upsert(
    docs.map((d) => ({ ...d, venture_id: ventureId, phase_number: phase, round, source, updated_at: new Date().toISOString() })),
    { onConflict: "venture_id,phase_number,round,kind" },
  );
  if (error) throw new Error(error.message);
}

/** Doubts of the Preparation: answers per phase (latest round of each) and the ones still open. */
export async function loadDoubts(db: SupabaseClient, ventureId: string) {
  const [{ data: prep }, { data: docs }] = await Promise.all([
    db.from("consolidated_docs").select("data").eq("venture_id", ventureId).eq("phase_number", 0).eq("kind", "block_summaries").order("round", { ascending: false }).limit(1).maybeSingle(),
    db.from("consolidated_docs").select("phase_number, round, data").eq("venture_id", ventureId).eq("kind", "doubt_answers").order("round", { ascending: false }),
  ]);
  const byPhase = new Map<number, DoubtItem[]>();
  for (const d of docs ?? []) if (!byPhase.has(d.phase_number)) byPhase.set(d.phase_number, (d.data as { items?: DoubtItem[] }).items ?? []);
  const all = prepDoubts(((prep?.data as { items?: BlockSummary[] })?.items) ?? []);
  return { all, byPhase, open: openDoubts(all, [...byPhase.values()]) };
}
