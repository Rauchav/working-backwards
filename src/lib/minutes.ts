import "server-only";
// Data for the phase minutes ("acta") and its CSV / Word exports. Uses the caller's RLS client.
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadDoubts, loadPhaseData } from "@/lib/phase-data";
import { CONSOLIDATION_STATES, METHODS, PHASES, TAGS, type BlockType, type ConsolidationState, type Method, type Tag } from "@/method/blueprint";
import { blockLines } from "@/lib/block-text";
import type { BlockData } from "@/lib/validation";

export async function loadMinutes(db: SupabaseClient, ventureId: string, phase: number) {
  const [{ data: v }, { data: ph }] = await Promise.all([
    db.from("ventures").select("name, decision, content_version_id").eq("id", ventureId).single(),
    db.from("venture_phases").select("*").eq("venture_id", ventureId).eq("phase_number", phase).single(),
  ]);
  if (!v || !ph || ph.published_round < 1) return null;
  const round = ph.published_round;
  const data = await loadPhaseData(db, ventureId, phase, round);
  const [{ data: rows }, { data: gates }, { data: votes }, { data: tasks }, { data: decision }] = await Promise.all([
    db.from("consolidation_rows").select("question_id, status, difference_kind, agreement, confirmed_by").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", round),
    db.from("content_gate_items").select("id, text").eq("version_id", v.content_version_id).eq("phase_number", phase).order("position"),
    db.from("gate_votes").select("gate_item_id, user_id, accepted, comment").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", ph.round),
    db.from("tasks").select("title, status, due_date, assignee_text, methods, venture_members(full_name)").eq("venture_id", ventureId).eq("phase_number", phase),
    db.from("consolidated_docs").select("data").eq("venture_id", ventureId).eq("phase_number", 5).eq("kind", "decision").maybeSingle(),
  ]);
  const name = (uid: string) => data.people.find((p) => p.user_id === uid)?.name ?? "";
  const dq = phase >= 1 ? await loadDoubts(db, ventureId) : null;
  return {
    doubts: dq && dq.all.length ? {
      answered: (dq.byPhase.get(phase) ?? []).filter((i) => i.status === "confirmed").map((i) => ({ text: i.text, by: i.raised_by.join(", "), answer: i.answer, source: i.sources.map((x) => x.label).join(" · ") })),
      open: dq.open.map((d) => ({ text: d.text, by: d.raised_by.join(", ") })),
    } : null,
    idea: v.name, phaseTitle: PHASES[phase].title, round, phase: ph, people: data.people.map((p) => p.name),
    questions: data.questions.map((q) => {
      const r = rows?.find((x) => x.question_id === q.id);
      const state = (r?.status ?? "incompleto") as ConsolidationState;
      return {
        prompt: q.prompt, section: q.section, state: CONSOLIDATION_STATES[state].label, kind: r?.difference_kind ?? "", agreement: r?.agreement ?? "",
        answers: data.people.map((p) => {
          const a = data.answers.find((x) => x.question_id === q.id && x.user_id === p.user_id);
          return { name: p.name, body: a?.body ?? "", tag: a?.tag ? `[${a.tag}] ${TAGS[a.tag as Tag].label}` : "", evidence: a?.evidence ?? "", pending: a?.pending_data ?? "", methods: (a?.methods ?? []).map((m) => METHODS[m as Method]?.label ?? m).join(", ") };
        }),
      };
    }),
    blocks: data.blocks.map((b) => ({
      title: b.title,
      responses: data.people.map((p) => ({
        name: p.name,
        lines: blockLines(b.block_type as BlockType, b.config, data.blockResponses.find((r) => r.block_id === b.id && r.user_id === p.user_id)?.data as BlockData | undefined),
      })),
    })),
    gate: (gates ?? []).map((g) => ({ text: g.text, votes: (votes ?? []).filter((x) => x.gate_item_id === g.id).map((x) => `${name(x.user_id)}: ${x.accepted ? "acepta" : `falta (${x.comment})`}`) })),
    tasks: (tasks ?? []).map((t) => ({ title: t.title, status: t.status, due: t.due_date ?? "", who: (t.venture_members as unknown as { full_name: string } | null)?.full_name ?? t.assignee_text ?? "", methods: ((t.methods ?? []) as string[]).map((x) => METHODS[x as Method]?.label ?? x).join(", ") })),
    decision: phase === 5 ? (decision?.data as { decision?: string; plan?: { text?: string } } | null) : null,
  };
}
export type Minutes = NonNullable<Awaited<ReturnType<typeof loadMinutes>>>;

const csvCell = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
export function minutesCsv(m: Minutes) {
  const head = ["Sección", "Pregunta", "Estado", "Tipo de diferencia", "Acuerdo", ...m.people.flatMap((p) => [`${p} · respuesta`, `${p} · etiqueta`, `${p} · fuente`, `${p} · dato pendiente`, `${p} · medio sugerido`])];
  const lines = m.questions.map((q) => [q.section, q.prompt, q.state, q.kind, q.agreement, ...q.answers.flatMap((a) => [a.body, a.tag, a.evidence, a.pending, a.methods])]);
  return "﻿" + [head, ...lines].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** Word opens HTML saved as .doc; no extra dependency needed. */
export function minutesDoc(m: Minutes) {
  return `<html><head><meta charset="utf-8"><title>Acta</title></head><body style="font-family:Arial">
<h1>Acta · ${esc(m.idea)}</h1><h2>${esc(m.phaseTitle)}${m.round > 1 ? ` · ronda ${m.round}` : ""}</h2>
<p>Participantes: ${esc(m.people.join(", "))}</p>
${m.decision?.decision ? `<h2>Decisión: ${esc(m.decision.decision)}</h2><p>Plan de 7 días: ${esc(m.decision.plan?.text ?? "")}</p>` : ""}
${m.questions.length ? "" : "<p>Esta fase solo tiene bloques.</p>"}<h2>Preguntas</h2><table border="1" cellpadding="4" style="border-collapse:collapse"><tr><th>Pregunta</th><th>Estado</th><th>Acuerdo</th></tr>
${m.questions.map((q) => `<tr><td>${esc(q.prompt)}</td><td>${esc(q.state)}${q.kind ? ` (${esc(q.kind)})` : ""}</td><td>${esc(q.agreement)}</td></tr>`).join("")}</table>
${m.blocks.length ? `<h2>Bloques</h2>${m.blocks.map((b) => `<h3>${esc(b.title)}</h3>${b.responses.map((r) => `<p><strong>${esc(r.name)}</strong></p><ul>${r.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`).join("")}`).join("")}` : ""}
<h2>Puerta</h2><ul>${m.gate.map((g) => `<li>${esc(g.text)}: ${esc(g.votes.join("; ") || "sin votos")}</li>`).join("")}</ul>
${m.doubts ? `<h2>Dudas de la Preparación</h2>${m.doubts.answered.map((d) => `<p><strong>${esc(d.text)}</strong> (${esc(d.by)})<br>Respuesta: ${esc(d.answer)}<br><em>Fuente: ${esc(d.source)}</em></p>`).join("") || "<p>Ninguna respondida en esta fase.</p>"}${m.doubts.open.length ? `<p>Siguen abiertas:</p><ul>${m.doubts.open.map((d) => `<li>${esc(d.text)} (${esc(d.by)})</li>`).join("")}</ul>` : ""}` : ""}
<h2>Tareas</h2><ul>${m.tasks.map((t) => `<li>${esc(t.title)} — ${esc(t.who || "sin responsable")} — ${esc(t.due || "sin fecha")} — ${esc(t.status)}${t.methods ? ` — medio: ${esc(t.methods)}` : ""}</li>`).join("")}</ul>
</body></html>`;
}
