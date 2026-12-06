"use server";
// Consolidation, matrix, meeting, gate and task actions. Permissions: RLS + SQL functions (as the signed-in user).
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendly, type ActionResult } from "@/lib/action-result";
import { notify } from "@/lib/notify";
import { computeDeterministic, loadPhaseData, writeProposals } from "@/lib/phase-data";
import { REVIEW_CHECKLIST } from "@/lib/consolidate";
import { fmtDate } from "@/lib/venture";
import { validateNextPhase, validateRound } from "@/lib/schedule";
import { taskDoneError } from "@/lib/validation";
import type { DoubtItem } from "@/lib/doubts";
import { PHASES, onlyMethods, type ConsolidationState } from "@/method/blueprint";

async function ctx(ventureId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: role } = await supabase.rpc("my_role", { v: ventureId });
  return { supabase, user: user!, role: role as string | null };
}
const refresh = (ventureId: string) => revalidatePath(`/i/${ventureId}`, "layout");

export async function remind(ventureId: string, phase: number): Promise<ActionResult> {
  const { supabase, role } = await ctx(ventureId);
  if (role !== "consolidator") return { ok: false, error: "Solo el Consolidador puede recordar." };
  const { data } = await supabase.rpc("phase_progress", { v: ventureId, p: phase });
  const missing = ((data ?? []) as { user_id: string; submitted: boolean }[]).filter((m) => !m.submitted).map((m) => m.user_id);
  if (!missing.length) return { ok: false, error: "Todos ya enviaron." };
  const { data: ph } = await supabase.from("venture_phases").select("due_at").eq("venture_id", ventureId).eq("phase_number", phase).single();
  const hours = ph?.due_at ? Math.max(0, Math.round((Date.parse(ph.due_at) - Date.now()) / 3600_000)) : 0;
  await notify.toUsers(ventureId, missing, "reminder", { phase, hours }, `/fase/${phase}`);
  return { ok: true, data: missing.length };
}

export async function reopenSubmission(ventureId: string, phase: number, userId: string, reason?: string): Promise<ActionResult> {
  const { supabase } = await ctx(ventureId);
  const { error } = await supabase.rpc("reopen_submission", { v: ventureId, p: phase, who: userId, reason: reason ?? "" });
  refresh(ventureId);
  return friendly(error);
}

/** Consolidation without AI: start (if open), compute deterministically, write proposals. */
export async function consolidateManual(ventureId: string, phase: number): Promise<ActionResult> {
  const { supabase, role } = await ctx(ventureId);
  if (role !== "consolidator") return { ok: false, error: "Solo el Consolidador puede consolidar." };
  const { data: ph } = await supabase.from("venture_phases").select("status").eq("venture_id", ventureId).eq("phase_number", phase).single();
  if (ph?.status === "open") {
    const { error } = await supabase.rpc("start_consolidation", { v: ventureId, p: phase });
    if (error) return friendly(error);
  }
  try {
    const d = await loadPhaseData(supabase, ventureId, phase);
    await writeProposals(supabase, ventureId, phase, d.round, "auto", computeDeterministic(d, phase));
  } catch (e) {
    console.error("consolidateManual", (e as Error).message);
    return { ok: false, error: "No se pudo guardar la consolidación." };
  }
  refresh(ventureId);
  return { ok: true };
}

export async function confirmRow(ventureId: string, rowId: string, patch: {
  status?: ConsolidationState; difference_kind?: "dato" | "decision" | null; agreement?: string | null; dispute_resolution?: "dato" | "decision";
}): Promise<ActionResult> {
  const { supabase, user } = await ctx(ventureId);
  const clean: Record<string, unknown> = Object.fromEntries(Object.entries(patch).filter(([k]) => ["status", "difference_kind", "agreement", "dispute_resolution"].includes(k)));
  // disputed classification resolved in the meeting: it stays a decision, or becomes data to validate (then it gets a task)
  if (clean.dispute_resolution) clean.difference_kind = clean.dispute_resolution;
  const { data, error } = await supabase.from("consolidation_rows").update({ ...clean, confirmed_by: user.id, confirmed_at: new Date().toISOString() })
    .eq("id", rowId).eq("venture_id", ventureId).select("id");
  if (!error && !data?.length) return { ok: false, error: "No tienes permiso para editar en esta etapa." };
  refresh(ventureId);
  return friendly(error);
}

export async function toggleChecklist(ventureId: string, phase: number, round: number, index: number, done: boolean): Promise<ActionResult> {
  const { supabase, user } = await ctx(ventureId);
  const { data: doc } = await supabase.from("consolidated_docs").select("data").eq("venture_id", ventureId)
    .eq("phase_number", phase).eq("round", round).eq("kind", "review_checklist").maybeSingle();
  // created on first use (block-only phases may never run a consolidation)
  const base = (doc?.data.items as { label: string; done: boolean }[] | undefined) ?? REVIEW_CHECKLIST.map((label) => ({ label, done: false }));
  const items = base.map((it, i) => (i === index ? { ...it, done } : it));
  const { error } = await supabase.from("consolidated_docs").upsert(
    { venture_id: ventureId, phase_number: phase, round, kind: "review_checklist", data: { items }, source: "human", confirmed_by: user.id, confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { onConflict: "venture_id,phase_number,round,kind" },
  );
  refresh(ventureId);
  return friendly(error);
}

export async function publishMatrix(ventureId: string, phase: number): Promise<ActionResult> {
  const { supabase } = await ctx(ventureId);
  const { error } = await supabase.rpc("publish_matrix", { v: ventureId, p: phase });
  if (!error) {
    const { data: ph } = await supabase.from("venture_phases").select("meeting_at").eq("venture_id", ventureId).eq("phase_number", phase).single();
    const { data: v } = await supabase.from("ventures").select("video_link").eq("id", ventureId).single();
    await notify.toAll(ventureId, "matrix_published", { phase, meeting: ph?.meeting_at ? fmtDate(ph.meeting_at, "UTC") + " UTC" : "", video: v?.video_link ?? "" }, `/fase/${phase}/matriz`);
    await sendDoubtAnswers(supabase, ventureId, phase);
  }
  refresh(ventureId);
  return friendly(error);
}

/** Open tasks of the phase must have owner and date before the meeting is closed. */
async function tasksWithoutOwnerOrDate(supabase: Awaited<ReturnType<typeof createClient>>, ventureId: string, phase: number) {
  const { data } = await supabase.from("tasks").select("title, assignee_member_id, assignee_text, due_date").eq("venture_id", ventureId)
    .eq("phase_number", phase).in("status", ["todo", "doing"]);
  return (data ?? []).filter((t) => !(t.assignee_member_id || t.assignee_text?.trim()) || !t.due_date).map((t) => t.title);
}
const missingMsg = (titles: string[]) => `Antes de cerrar la reunión, confirma responsable y fecha de: ${titles.slice(0, 5).join(" · ")}${titles.length > 5 ? "…" : ""}`;

/**
 * Closes the meeting with no pending items: the next phase's deadline and meeting are defined, then the phase closes
 * (the database opens the next one). A forced close keeps its written reason.
 */
export async function closePhase(ventureId: string, phase: number, reason?: string, next?: { due: string; meeting: string }): Promise<ActionResult> {
  const { supabase } = await ctx(ventureId);
  if (!reason?.trim()) {
    const missing = await tasksWithoutOwnerOrDate(supabase, ventureId, phase);
    if (missing.length) return { ok: false, error: missingMsg(missing) };
  }
  if (phase < 5) {
    const errors = next ? validateNextPhase(next.due, next.meeting) : ["Define la fecha límite y la reunión de la fase siguiente."];
    if (errors.length) return { ok: false, error: errors.join(" ") };
    const { error } = await supabase.rpc("set_phase_schedule", { v: ventureId, p: phase + 1, opens: null, due: next!.due, meeting: next!.meeting });
    if (error) return friendly(error);
  }
  const { error } = await supabase.rpc("close_phase", { v: ventureId, p: phase, force_reason: reason || null });
  if (!error) {
    const nextN = phase < 5 ? phase + 1 : undefined;
    await notify.toAll(ventureId, "phase_closed", { phase, next: nextN });
    if (nextN !== undefined) await notify.toAll(ventureId, "phase_opened", { phase: nextN, due: fmtDate(next!.due, "UTC") + " UTC" }, `/fase/${nextN}`);
  }
  refresh(ventureId);
  return friendly(error);
}

/** Pending items remain: the next meeting is a validation meeting and a short round opens with only those questions. */
export async function newRound(ventureId: string, phase: number, questionIds: string[], dueIso: string, meetingIso: string): Promise<ActionResult> {
  if (!questionIds.length) return { ok: false, error: "Elige al menos una pregunta pendiente." };
  const errors = validateRound(dueIso, meetingIso);
  if (errors.length) return { ok: false, error: errors.join(" ") };
  const { supabase } = await ctx(ventureId);
  const missing = await tasksWithoutOwnerOrDate(supabase, ventureId, phase);
  if (missing.length) return { ok: false, error: missingMsg(missing) };
  const { error } = await supabase.rpc("new_round", { v: ventureId, p: phase, question_ids: questionIds, due: dueIso, meeting: meetingIso });
  if (!error) await notify.toAll(ventureId, "validation_round", { phase, n: questionIds.length, due: fmtDate(dueIso, "UTC") + " UTC", meeting: fmtDate(meetingIso, "UTC") + " UTC" }, `/fase/${phase}`);
  refresh(ventureId);
  return friendly(error);
}

export async function vote(ventureId: string, phase: number, round: number, gateItemId: string, accepted: boolean, comment = ""): Promise<ActionResult> {
  const { supabase, user } = await ctx(ventureId);
  if (!accepted && !comment.trim()) return { ok: false, error: "Si no aceptas, escribe qué falta." };
  const { error } = await supabase.from("gate_votes").upsert(
    { venture_id: ventureId, phase_number: phase, round, gate_item_id: gateItemId, user_id: user.id, accepted, comment: comment.trim(), updated_at: new Date().toISOString() },
    { onConflict: "gate_item_id,user_id,round" },
  );
  refresh(ventureId);
  return friendly(error);
}

export async function toggleStar(ventureId: string, phase: number, round: number, questionId: string, on: boolean): Promise<ActionResult> {
  const { supabase, user } = await ctx(ventureId);
  if (on) {
    const { count } = await supabase.from("matrix_stars").select("*", { count: "exact", head: true })
      .eq("venture_id", ventureId).eq("phase_number", phase).eq("round", round).eq("user_id", user.id);
    if ((count ?? 0) >= 3) return { ok: false, error: "Máximo 3 estrellas: elige los puntos más importantes." };
    const { error } = await supabase.from("matrix_stars").insert({ venture_id: ventureId, phase_number: phase, round, question_id: questionId, user_id: user.id });
    refresh(ventureId);
    return friendly(error);
  }
  const { error } = await supabase.from("matrix_stars").delete().eq("question_id", questionId).eq("user_id", user.id).eq("round", round);
  refresh(ventureId);
  return friendly(error);
}

export async function createTask(ventureId: string, t: {
  phase: number | null; title: string; detail?: string; assignee_member_id?: string | null; assignee_text?: string | null;
  due_date?: string | null; question_id?: string | null; source?: "human" | "auto" | "claude"; methods?: string[]; done_criteria?: string | null;
}): Promise<ActionResult> {
  return createTasks(ventureId, [t]);
}

type NewTask = Parameters<typeof createTask>[1];
/** "Crear todas las tareas": the proposals as edited in the panel or meeting, confirmed by a person. */
export async function createTasks(ventureId: string, ts: NewTask[]): Promise<ActionResult> {
  if (!ts.length) return { ok: false, error: "No hay tareas para crear." };
  if (ts.some((t) => !t.title.trim())) return { ok: false, error: "Escribe el título de la tarea." };
  const { supabase, user } = await ctx(ventureId);
  const { error } = await supabase.from("tasks").insert(ts.map((t) => ({
    venture_id: ventureId, phase_number: t.phase, title: t.title.trim(), detail: t.detail ?? "",
    assignee_member_id: t.assignee_member_id || null, assignee_text: t.assignee_text?.trim() || null,
    due_date: t.due_date || null, question_id: t.question_id || null, source: t.source ?? "human", methods: onlyMethods(t.methods),
    done_criteria: t.done_criteria?.trim() || null, confirmed_by: user.id, created_by: user.id,
  })));
  refresh(ventureId);
  return error ? friendly(error) : { ok: true, data: ts.length };
}

export async function updateTask(ventureId: string, id: string, patch: Record<string, unknown>): Promise<ActionResult> {
  const allowed = ["status", "evidence_url", "evidence_path", "assignee_member_id", "assignee_text", "due_date", "title", "detail", "methods", "done_criteria", "result_summary"];
  const { supabase, user } = await ctx(ventureId);
  const clean: Record<string, unknown> = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
  if (typeof clean.result_summary === "string") clean.result_summary = clean.result_summary.trim() || null;
  if (clean.status === "done") {
    const { data: t } = await supabase.from("tasks").select("evidence_url, evidence_path, result_summary").eq("id", id).single();
    const err = taskDoneError({ ...t, ...clean } as never);
    if (err) return { ok: false, error: err };
  }
  if ("methods" in clean) clean.methods = onlyMethods(clean.methods);
  if (clean.status === "verified") clean.verified_by = user.id;
  const { data, error } = await supabase.from("tasks").update({ ...clean, updated_at: new Date().toISOString() }).eq("id", id).eq("venture_id", ventureId).select("id");
  if (!error && !data?.length) return { ok: false, error: "No puedes editar esta tarea." };
  refresh(ventureId);
  return friendly(error);
}

export async function recordDecision(ventureId: string, decision: string, plan: string): Promise<ActionResult> {
  if (!plan.trim()) return { ok: false, error: "Escribe el plan de los próximos 7 días." };
  const { supabase } = await ctx(ventureId);
  const { error } = await supabase.rpc("record_decision", { v: ventureId, d: decision, plan: { text: plan.trim() } });
  if (!error) await notify.toAll(ventureId, "phase_closed", { phase: 5 });
  refresh(ventureId);
  return friendly(error);
}

export async function sendMeetingSummary(ventureId: string, phase: number, round: number): Promise<ActionResult> {
  const { supabase, role } = await ctx(ventureId);
  if (role !== "consolidator" && role !== "facilitator") return { ok: false, error: "Solo Consolidador o Facilitador." };
  const [{ data: rows }, { data: tasks }] = await Promise.all([
    supabase.from("consolidation_rows").select("agreement, content_questions(prompt)").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", round).not("agreement", "is", null),
    supabase.from("tasks").select("title, due_date, assignee_text, venture_members(full_name)").eq("venture_id", ventureId).eq("phase_number", phase),
  ]);
  const lines = [
    `Resumen de ${PHASES[phase].title}.`,
    "Acuerdos:",
    ...(rows ?? []).map((r) => `• ${(r.content_questions as unknown as { prompt: string })?.prompt}: ${r.agreement}`),
    "Tareas:",
    ...(tasks ?? []).map((t) => `• ${t.title} — ${(t.venture_members as unknown as { full_name: string } | null)?.full_name ?? t.assignee_text ?? "sin responsable"} — ${t.due_date ?? "sin fecha"}`),
  ];
  await notify.toAll(ventureId, "meeting_summary", { phase, lines }, `/fase/${phase}/acta`);
  return { ok: true };
}

/** Consolidated press release v1 (Phase 1). Written by the Consolidator; RLS: can_edit_consolidation. */
export async function savePressReleaseV1(ventureId: string, data: unknown): Promise<ActionResult> {
  if (JSON.stringify(data ?? {}).length > 30000) return { ok: false, error: "Demasiado largo." };
  const { supabase, user } = await ctx(ventureId);
  const { data: ph } = await supabase.from("venture_phases").select("round").eq("venture_id", ventureId).eq("phase_number", 1).single();
  const { error } = await supabase.from("consolidated_docs").upsert(
    { venture_id: ventureId, phase_number: 1, round: ph?.round ?? 1, kind: "press_release_v1", data, source: "human", confirmed_by: user.id, confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() },
    { onConflict: "venture_id,phase_number,round,kind" },
  );
  refresh(ventureId);
  return friendly(error);
}

// ───────── doubts of the Preparation answered along the way ─────────
type Db = Awaited<ReturnType<typeof createClient>>;
async function doubtDoc(supabase: Db, ventureId: string, phase: number) {
  const { data } = await supabase.from("consolidated_docs").select("round, data").eq("venture_id", ventureId).eq("phase_number", phase)
    .eq("kind", "doubt_answers").order("round", { ascending: false }).limit(1).maybeSingle();
  return data ? { round: data.round as number, items: ((data.data as { items?: DoubtItem[] }).items ?? []) } : null;
}
const saveDoubts = (supabase: Db, ventureId: string, phase: number, round: number, items: DoubtItem[], userId?: string) =>
  supabase.from("consolidated_docs").update({
    data: { items }, updated_at: new Date().toISOString(), ...(userId ? { source: "human", confirmed_by: userId, confirmed_at: new Date().toISOString() } : {}),
  }).eq("venture_id", ventureId).eq("phase_number", phase).eq("round", round).eq("kind", "doubt_answers").select("id");

/** Emails each confirmed answer to whoever raised the doubt, once, and only after the matrix is published (blind rule). */
async function sendDoubtAnswers(supabase: Db, ventureId: string, phase: number) {
  const doc = await doubtDoc(supabase, ventureId, phase);
  const { data: ph } = await supabase.from("venture_phases").select("status").eq("venture_id", ventureId).eq("phase_number", phase).single();
  if (!doc || (ph?.status !== "published" && ph?.status !== "closed")) return;
  const pending = doc.items.filter((i) => i.status === "confirmed" && !i.notified);
  if (!pending.length) return;
  const { data: members } = await supabase.from("venture_members").select("user_id, full_name").eq("venture_id", ventureId).eq("status", "active");
  for (const i of pending) {
    const to = (members ?? []).filter((m) => i.raised_by.includes(m.full_name ?? "")).map((m) => m.user_id);
    if (to.length) await notify.toUsers(ventureId, to, "doubt_answered", { phase, doubt: i.text, answer: i.answer, sources: i.sources.map((s) => s.label).join(" · ") }, `/fase/${phase}/acta`);
  }
  await saveDoubts(supabase, ventureId, phase, doc.round, doc.items.map((i) => (pending.includes(i) ? { ...i, notified: true } : i)));
}

/** The Consolidator confirms (optionally editing the answer) or discards Claude's proposed answer to a doubt. */
export async function reviewDoubt(ventureId: string, phase: number, key: string, status: "confirmed" | "discarded", answer?: string): Promise<ActionResult> {
  const { supabase, user, role } = await ctx(ventureId);
  if (role !== "consolidator") return { ok: false, error: "Solo el Consolidador confirma respuestas." };
  if (status === "confirmed" && !answer?.trim()) return { ok: false, error: "Escribe la respuesta." };
  const doc = await doubtDoc(supabase, ventureId, phase);
  if (!doc?.items.some((i) => i.key === key)) return { ok: false, error: "No se encontró la duda." };
  const items = doc.items.map((i) => (i.key === key ? { ...i, status, answer: answer?.trim() || i.answer } : i));
  const { data, error } = await saveDoubts(supabase, ventureId, phase, doc.round, items, user.id);
  if (!error && !data?.length) return { ok: false, error: "No tienes permiso para editar en esta etapa." };
  if (!error && status === "confirmed") await sendDoubtAnswers(supabase, ventureId, phase);
  refresh(ventureId);
  return friendly(error);
}
