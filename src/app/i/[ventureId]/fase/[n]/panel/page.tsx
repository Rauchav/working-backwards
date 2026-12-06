import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { VentureWhatNow } from "@/components/venture-what-now";
import { buttonVariants } from "@/components/ui/button";
import { fmtDate, getStatus } from "@/lib/venture";
import { PHASES } from "@/method/blueprint";
import { REVIEW_CHECKLIST, isOpenRow, type BlockSummary, type Findings, type ProposedTask } from "@/lib/consolidate";
import { BlockSummaries } from "@/components/block-summaries";
import { cn } from "@/lib/utils";
import { consolidateManual, publishMatrix, remind, reopenSubmission } from "../phase-actions";
import { AiConsolidate } from "./ai-consolidate";
import { loadDoubts } from "@/lib/phase-data";
import { Checklist, CloseMeeting, DecisionForm, DoubtReview, FindingsList, PressReleaseV1, ProposedTasks, ReviewRows, TestTools } from "./panel-client";

type Progress = { user_id: string; full_name: string | null; role: string | null; answered: number; submitted: boolean };

export default async function PanelPage({ params }: { params: Promise<{ ventureId: string; n: string }> }) {
  const { ventureId, n } = await params;
  const phaseNumber = Number(n);
  if (!PHASES[phaseNumber]) notFound();
  const s = await getStatus(ventureId);
  const { supabase, venture, phases, role, tz } = s;
  if (role !== "consolidator") redirect(`/i/${ventureId}/fase/${phaseNumber}/matriz`);
  const phase = phases.find((p) => p.phase_number === phaseNumber);
  if (!phase) notFound();
  const round = phase.round;

  const [{ data: progressRaw }, { data: rows }, { data: docs }, { data: members }, { data: gates }, { data: votes }, { data: run }, { count: phaseQuestions }, { data: phaseTasks }, { data: finalDoc }, { data: reportRun }] = await Promise.all([
    supabase.rpc("phase_progress", { v: ventureId, p: phaseNumber }),
    supabase.from("consolidation_rows").select("*, content_questions(prompt, section, position)").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("consolidated_docs").select("kind, data, source, confirmed_by").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("venture_members").select("id, user_id, full_name").eq("venture_id", ventureId).eq("status", "active").order("created_at"),
    supabase.from("content_gate_items").select("id, text").eq("version_id", venture.content_version_id!).eq("phase_number", phaseNumber).order("position"),
    supabase.from("gate_votes").select("gate_item_id, user_id, accepted, comment").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("ai_runs").select("id, status, step, error, mock, cost_usd").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round).eq("kind", "consolidation").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    phase.round_question_ids
      ? Promise.resolve({ count: phase.round_question_ids.length })
      : supabase.from("content_questions").select("id", { count: "exact", head: true }).eq("version_id", venture.content_version_id!).eq("phase_number", phaseNumber),
    supabase.from("tasks").select("title, question_id, status, due_date, assignee_member_id, assignee_text").eq("venture_id", ventureId).eq("phase_number", phaseNumber),
    supabase.from("consolidated_docs").select("data").eq("venture_id", ventureId).eq("phase_number", 5).eq("kind", "final_report").order("round", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("ai_runs").select("id, status, step, error, mock, cost_usd").eq("venture_id", ventureId).eq("phase_number", 5).eq("kind", "final_report").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const progress = (progressRaw ?? []) as Progress[];
  const doc = (k: string) => docs?.find((d) => d.kind === k);
  const sortedRows = (rows ?? []).sort((a, b) => a.content_questions.position - b.content_questions.position);
  const savedChecklist = doc("review_checklist")?.data.items as { label: string; done: boolean }[] | undefined;
  const checklist = savedChecklist ?? REVIEW_CHECKLIST.map((label) => ({ label, done: false }));
  // Phases made only of blocks (e.g. a Preparation with just a table) have nothing to consolidate per question.
  const blocksOnly = (phaseQuestions ?? 0) === 0;
  const hasReview = sortedRows.length > 0 || blocksOnly;
  const participants = progress.map((p) => p.user_id);
  const allSubmitted = progress.length > 0 && progress.every((p) => p.submitted);
  const deadlinePassed = phase.due_at ? Date.now() + venture.time_offset_hours * 3600_000 >= Date.parse(phase.due_at) : false;
  const canConsolidate = phase.status === "open" && (allSubmitted || deadlinePassed);
  const base = `/i/${ventureId}/fase/${phaseNumber}`;
  const spec = PHASES[phaseNumber];
  const openTasks = (phaseTasks ?? []).filter((t) => t.status === "todo" || t.status === "doing");
  const openTaskQs = new Set(openTasks.map((t) => t.question_id).filter(Boolean));
  const pendingCount = sortedRows.filter(isOpenRow).length;
  const voters = (members ?? []).filter((m) => participants.includes(m.user_id));
  const gateUnanimous = (gates ?? []).every((g) => voters.every((m) => votes?.some((x) => x.gate_item_id === g.id && x.user_id === m.user_id && x.accepted)));
  const memberOpts = (members ?? []).map((m) => ({ id: m.id, user_id: m.user_id, name: m.full_name ?? "" }));
  const findings = doc("findings")?.data as Findings | undefined;
  const doubts = phaseNumber >= 1 && (phase.status === "consolidating" || phase.status === "published") ? await loadDoubts(supabase, ventureId) : null;
  const report = finalDoc?.data as { recommendation?: { decision: string; summary: string } } | undefined;

  return (
    <>
      <VentureWhatNow ventureId={ventureId} />
      <div>
        <p className="text-sm font-bold text-blue">Panel del Consolidador{round > 1 ? ` · ronda ${round}` : ""}</p>
        <h1 className="text-2xl font-black text-navy">{spec.title}</h1>
        <p className="text-sm text-muted-foreground">Estado: <strong>{STATUS[phase.status]}</strong> · Entrega: {fmtDate(phase.due_at, tz)} · Reunión{round > 1 ? " de validación" : ""}: {fmtDate(phase.meeting_at, tz)}</p>
        {sortedRows.length > 0 && (phase.status === "consolidating" || phase.status === "published") && (
          <p className="mt-1 text-sm font-bold">Ronda {round}: quedan {pendingCount} de {sortedRows.length} pendientes{pendingCount === 0 && gateUnanimous && phaseNumber < 5 ? " · ✔ Listo para cerrar la fase" : ""}</p>
        )}
      </div>

      {venture.is_test && <TestTools ventureId={ventureId} phase={phaseNumber} status={phase.status} aiMock={venture.ai_mock} aiAvailable={!!process.env.ANTHROPIC_API_KEY && process.env.AI_MOCK !== "1"} />}

      {/* 1. deliveries */}
      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="deliv">
        <h2 id="deliv" className="text-lg font-black text-navy">1. Entregas</h2>
        <ul className="space-y-2">
          {progress.map((p) => (
            <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">{p.full_name}</span>
              <span className="flex items-center gap-2">
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", p.submitted ? "bg-green/15 text-green ring-1 ring-inset ring-green/30" : p.answered ? "bg-orange/15 text-orange ring-1 ring-inset ring-orange/30" : "bg-red/15 text-red ring-1 ring-inset ring-red/30")}>
                  {p.submitted ? "✔ Enviado" : p.answered ? `◐ En curso (${p.answered})` : "✖ Sin empezar"}
                </span>
                {phase.status === "open" && p.submitted && (
                  <ActionButton action={reopenSubmission.bind(null, ventureId, phaseNumber, p.user_id)} label="Reabrir" variant="ghost" size="sm" reasonLabel="Motivo para reabrir su entrega" />
                )}
              </span>
            </li>
          ))}
        </ul>
        {phase.status === "open" && !allSubmitted && (
          <ActionButton action={remind.bind(null, ventureId, phaseNumber)} label="Recordar a quienes faltan" variant="outline" done="Recordatorio enviado." />
        )}
      </section>

      {/* 2. consolidation */}
      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="cons">
        <h2 id="cons" className="text-lg font-black text-navy">2. Consolidación</h2>
        {phase.status === "open" && !canConsolidate && (
          <p className="text-sm">Podrás consolidar cuando todos envíen o venza la fecha límite ({fmtDate(phase.due_at, tz)}). Si cierras sin la entrega de alguien, quedará constancia.</p>
        )}
        {(canConsolidate || phase.status === "consolidating" || phase.status === "published") && (
          <div className="flex flex-col gap-3 sm:flex-row">
            <AiConsolidate ventureId={ventureId} phase={phaseNumber} lastRun={run ?? null} disabled={!canConsolidate && phase.status === "open"} />
            <ActionButton action={consolidateManual.bind(null, ventureId, phaseNumber)} label={phase.status === "open" ? "Consolidar sin IA" : "Recalcular sin IA"} variant="outline" size="lg" />
          </div>
        )}
        {phase.status === "published" && <p className="text-xs text-muted-foreground">La matriz ya está publicada: volver a consolidar actualiza las propuestas que ven todos; lo que confirmaste no se pisa.</p>}
        {blocksOnly && (phase.status === "open" || phase.status === "consolidating") && (
          <p className="rounded-lg bg-muted p-3 text-sm font-semibold">Esta fase solo tiene bloques, no hay preguntas que consolidar. Revisa las respuestas de cada socio y publica.</p>
        )}
        {blocksOnly && phase.status === "consolidating" && (
          <Link href={`${base}/matriz`} className={buttonVariants({ variant: "outline" })}>Ver las respuestas de cada socio</Link>
        )}
        {!blocksOnly && phase.status === "consolidating" && sortedRows.length === 0 && <p className="text-sm">Pulsa una de las opciones para generar la propuesta.</p>}
      </section>

      {hasReview && (phase.status === "consolidating" || phase.status === "published") && (
        <section className="space-y-3 rounded-xl border border-gold/40 bg-card p-4" aria-labelledby="rev">
          <h2 id="rev" className="text-lg font-black text-navy">3. Revisión en orden</h2>
          <p className="text-sm">Todo lo que viene de Claude o del cálculo automático es una <strong>propuesta</strong>. Lo que confirmas queda “Confirmado por ti”.</p>
          <Checklist ventureId={ventureId} phase={phaseNumber} round={round} items={checklist} />
        </section>
      )}

      {sortedRows.length > 0 && (phase.status === "consolidating" || phase.status === "published") && (
        <>

          <ReviewRows
            ventureId={ventureId}
            rows={sortedRows.map((r) => ({
              id: r.id, prompt: r.content_questions.prompt, section: r.content_questions.section, status: r.status, difference_kind: r.difference_kind,
              candidate_agreement: r.candidate_agreement, agreement: r.agreement, quality_alerts: r.quality_alerts, suggested_tags: r.suggested_tags,
              person_summaries: r.person_summaries, source: r.source, confirmed: !!r.confirmed_by, tag_dispute: r.tag_dispute, dispute_resolution: r.dispute_resolution,
            }))}
            coherence={(doc("coherence")?.data.items ?? []) as { press_release_quote: string; answer_quote: string; who: string; note: string }[]}
          />


          <section className="space-y-2 rounded-xl border bg-card p-4" aria-labelledby="ag">
            <h2 id="ag" className="text-lg font-black text-navy">Agenda propuesta</h2>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {((doc("agenda")?.data.items ?? []) as { label: string; minutes: number; items: { prompt: string }[] }[]).map((a) => (
                <li key={a.label}><strong>{a.label}</strong> · {a.minutes} min{a.items.length ? `: ${a.items.map((i) => i.prompt).join(" · ")}` : ""}</li>
              ))}
            </ol>
            <p className="text-sm">Preparación de la puerta: <strong>{READY[(doc("gate_readiness")?.data.status as string) ?? ""] ?? "—"}</strong></p>
          </section>
        </>
      )}

      {(phase.status === "consolidating" || phase.status === "published") && doc("block_summaries") && (
        <BlockSummaries items={(doc("block_summaries")?.data.items ?? []) as BlockSummary[]} source={doc("block_summaries")?.source ?? "auto"} />
      )}

      {findings && (phase.status === "consolidating" || phase.status === "published") && <FindingsList f={findings} />}

      {(phase.status === "consolidating" || phase.status === "published") && ((doc("proposed_tasks")?.data.items ?? []) as unknown[]).length > 0 && (
        <ProposedTasks ventureId={ventureId} phase={phaseNumber} members={memberOpts}
          items={(doc("proposed_tasks")?.data.items ?? []) as ProposedTask[]} source={doc("proposed_tasks")?.source ?? "auto"}
          existing={(phaseTasks ?? []).map((t) => ({ title: t.title, question_id: t.question_id }))} />
      )}

      {doubts && doubts.all.length > 0 && (
        <DoubtReview ventureId={ventureId} phase={phaseNumber} items={doubts.byPhase.get(phaseNumber) ?? []} open={doubts.open} published={phase.status === "published"} />
      )}

      {phaseNumber === 1 && (phase.status === "consolidating" || phase.status === "published") && (
        <PressReleaseV1 ventureId={ventureId} initial={(doc("press_release_v1")?.data as never) ?? null} source={doc("press_release_v1")?.source} />
      )}

      {phase.status === "consolidating" && (sortedRows.length > 0 || blocksOnly) && (
        <section className="space-y-2 rounded-xl border bg-card p-4">
          <h2 className="text-lg font-black text-navy">4. Publicar la matriz</h2>
          <p className="text-sm">Publícala al menos 24 a 48 h antes de la reunión. Todos recibirán un aviso con instrucciones.</p>
          {checklist.some((c) => !c.done) && <p className="text-sm font-semibold">⚠ Aún hay casillas de revisión sin marcar.</p>}
          <ActionButton action={publishMatrix.bind(null, ventureId, phaseNumber)} label="Publicar matriz" variant="gold" size="xl" confirmText="PUBLICAR" />
        </section>
      )}

      {phase.status === "published" && (
        <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="gate">
          <h2 id="gate" className="text-lg font-black text-navy">5. {phaseNumber === 5 ? "Decisión final" : "Puerta y cierre"}</h2>
          <div className="flex flex-wrap gap-2">
            <Link href={`${base}/matriz`} className={buttonVariants({ variant: "outline" })}>Ver matriz</Link>
            <Link href={`${base}/reunion`} className={buttonVariants({ variant: "outline" })}>Modo reunión</Link>
            <Link href={`${base}/acta`} className={buttonVariants({ variant: "outline" })}>Acta (PDF / Word / CSV)</Link>
          </div>
          {phaseNumber === 5 ? (
            <>
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-bold">Informe final de Claude (recomendación GO / AJUSTAR / NO-GO)</p>
                <p className="text-xs text-muted-foreground">Claude lee los acuerdos, tareas, evidencias, votos y el comunicado v1 de todo el proceso. Es una recomendación: el equipo decide.</p>
                <AiConsolidate ventureId={ventureId} phase={5} kind="final_report" lastRun={reportRun ?? null} />
                {finalDoc && <Link href={`${base}/informe`} className={buttonVariants({ variant: "outline" })}>Ver informe final (imprimible)</Link>}
              </div>
              <DecisionForm ventureId={ventureId} recommendation={report?.recommendation ?? null} />
            </>
          ) : (
            <>
              {(gates ?? []).length === 0 && <p className="text-sm">Esta fase no tiene casillas de puerta: ciérrala cuando el equipo haya revisado las respuestas.</p>}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr><th className="p-1">Casilla</th>{voters.map((m) => <th key={m.id} className="p-1">{m.full_name}</th>)}</tr></thead>
                  <tbody>
                    {(gates ?? []).map((g) => (
                      <tr key={g.id} className="border-t">
                        <td className="p-1">{g.text}</td>
                        {voters.map((m) => {
                          const v = votes?.find((x) => x.gate_item_id === g.id && x.user_id === m.user_id);
                          return <td key={m.id} className="p-1 font-bold" title={v?.comment}>{!v ? "— sin votar" : v.accepted ? "☑ Acepta" : `☐ Falta: ${v.comment}`}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <CloseMeeting ventureId={ventureId} phase={phaseNumber} round={round} blocksOnly={blocksOnly}
                questions={sortedRows.map((r) => ({ id: r.question_id, prompt: r.content_questions.prompt, preselect: isOpenRow(r) || openTaskQs.has(r.question_id) }))}
                pendingCount={pendingCount} total={sortedRows.length} gateUnanimous={gateUnanimous}
                openTasks={openTasks.map((t) => ({ title: t.title, due: t.due_date }))}
                tasksMissing={openTasks.filter((t) => !(t.assignee_member_id || t.assignee_text?.trim()) || !t.due_date).map((t) => t.title)} />
            </>
          )}
        </section>
      )}
    </>
  );
}

const STATUS: Record<string, string> = { locked: "con candado", open: "respuestas abiertas", consolidating: "consolidando", published: "matriz publicada", closed: "cerrada" };
const READY: Record<string, string> = { listo: "✔ Lista", casi: "◐ Casi lista", falta: "✖ Falta trabajo" };
