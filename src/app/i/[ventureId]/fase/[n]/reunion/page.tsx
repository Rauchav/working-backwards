import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { getStatus } from "@/lib/venture";
import { loadPhaseData } from "@/lib/phase-data";
import { PHASES, type Tag } from "@/method/blueprint";
import { Meeting } from "./meeting";
import { FindingsList, ProposedTasks } from "../panel/panel-client";
import type { Findings, ProposedTask } from "@/lib/consolidate";

export default async function MeetingPage({ params }: { params: Promise<{ ventureId: string; n: string }> }) {
  const { ventureId, n } = await params;
  const phaseNumber = Number(n);
  if (!PHASES[phaseNumber]) notFound();
  const { supabase, venture, phases, role } = await getStatus(ventureId);
  if (!role) redirect(`/i/${ventureId}`);
  const phase = phases.find((p) => p.phase_number === phaseNumber);
  if (!phase) notFound();
  if (phase.status !== "published") {
    return <p className="rounded-xl border bg-card p-4">El modo reunión se abre cuando la matriz está publicada.</p>;
  }
  const round = phase.round;
  const data = await loadPhaseData(supabase, ventureId, phaseNumber, round);
  const [{ data: rows }, { data: docs }, { data: members }, { data: stars }, { data: phaseTasks }] = await Promise.all([
    supabase.from("consolidation_rows").select("id, question_id, status, difference_kind, agreement, candidate_agreement, tag_dispute, dispute_resolution").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("consolidated_docs").select("kind, data, source").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round).in("kind", ["agenda", "findings", "proposed_tasks"]),
    supabase.from("venture_members").select("id, user_id, full_name").eq("venture_id", ventureId).eq("status", "active").order("created_at"),
    supabase.from("matrix_stars").select("question_id").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("tasks").select("title, question_id").eq("venture_id", ventureId).eq("phase_number", phaseNumber),
  ]);
  const doc = (k: string) => docs?.find((d) => d.kind === k);
  const agendaDoc = doc("agenda");
  const proposals = (doc("proposed_tasks")?.data.items ?? []) as ProposedTask[];
  const canEdit = role === "facilitator" || role === "consolidator";
  const agenda = ((agendaDoc?.data.items ?? PHASES[phaseNumber].agenda.map((a) => ({ ...a, items: [] }))) as { key: string; label: string; minutes: number; items: { question_id: string }[] }[]);
  const starCount = (qid: string) => (stars ?? []).filter((s) => s.question_id === qid).length;
  const points = data.questions
    .map((q) => {
      const r = rows?.find((x) => x.question_id === q.id);
      return {
        rowId: r?.id ?? null, questionId: q.id, prompt: q.prompt, status: r?.status ?? "incompleto", kind: r?.difference_kind ?? null,
        agreement: r?.agreement ?? r?.candidate_agreement ?? "", agreed: !!r?.agreement, stars: starCount(q.id),
        dispute: !!r?.tag_dispute, resolution: (r?.dispute_resolution ?? null) as "dato" | "decision" | null,
        proposal: proposals.find((t) => t.question_id === q.id) ?? null,
        answers: data.people.map((p) => {
          const a = data.answers.find((x) => x.question_id === q.id && x.user_id === p.user_id);
          return { name: p.name, body: a?.body ?? "", tag: (a?.tag ?? null) as Tag | null };
        }),
      };
    })
    .filter((p) => p.status !== "coinciden" || p.stars > 0 || p.dispute);
  const order = agenda.flatMap((a) => a.items.map((i) => i.question_id));
  // disputed classifications go first
  points.sort((a, b) => Number(b.dispute) - Number(a.dispute) || (order.indexOf(a.questionId) + 1 || 999) - (order.indexOf(b.questionId) + 1 || 999) || b.stars - a.stars);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-blue">Modo reunión · {role === "facilitator" ? "conduces tú" : "conduce el Facilitador"}</p>
          <h1 className="text-2xl font-black text-navy">{PHASES[phaseNumber].title}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {venture.video_link && <a href={venture.video_link} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>Videollamada</a>}
          <Link href={`/i/${ventureId}/fase/${phaseNumber}/matriz`} className={buttonVariants({ variant: "outline" })}>Matriz</Link>
          <Link href={`/i/${ventureId}/fase/${phaseNumber}/matriz#puerta`} className={buttonVariants({ variant: "gold" })}>Votar la puerta</Link>
        </div>
      </div>
      <Meeting
        ventureId={ventureId}
        phase={phaseNumber}
        round={round}
        agenda={agenda.map((a) => ({ key: a.key, label: a.label, minutes: a.minutes }))}
        points={points}
        members={(members ?? []).map((m) => ({ id: m.id, name: m.full_name ?? "" }))}
        blocks={data.blocks.map((b) => ({
          id: b.id, type: b.block_type, title: b.title, config: b.config,
          responses: data.blockResponses.filter((r) => r.block_id === b.id).map((r) => ({ name: data.people.find((p) => p.user_id === r.user_id)?.name ?? "", data: r.data })),
        }))}
        canEdit={canEdit}
      />
      {doc("findings") && <FindingsList f={doc("findings")!.data as Findings} />}
      {proposals.length > 0 && (
        <ProposedTasks ventureId={ventureId} phase={phaseNumber} canEdit={canEdit} items={proposals} source={doc("proposed_tasks")?.source ?? "auto"}
          members={(members ?? []).map((m) => ({ id: m.id, user_id: m.user_id, name: m.full_name ?? "" }))}
          existing={(phaseTasks ?? []).map((t) => ({ title: t.title, question_id: t.question_id }))} />
      )}
      {phaseNumber < 5 && (
        <section className="space-y-2 rounded-xl border border-gold/40 bg-card p-4">
          <h2 className="text-lg font-black text-navy">Cerrar reunión (obligatorio)</h2>
          <p className="text-sm">1) Confirma responsables y fechas de las tareas. 2) Define la siguiente reunión: de validación si quedan pendientes (abre una ronda corta), o la de la fase siguiente si no quedan y la puerta es unánime. La reunión debe ser al menos 24 h después de la fecha de entrega más lejana de las tareas.</p>
          {role === "consolidator"
            ? <Link href={`/i/${ventureId}/fase/${phaseNumber}/panel#close-mtg`} className={buttonVariants({ variant: "gold" })}>Cerrar reunión</Link>
            : <p className="text-sm text-muted-foreground">Lo registra el Consolidador en su panel.</p>}
        </section>
      )}
    </>
  );
}
