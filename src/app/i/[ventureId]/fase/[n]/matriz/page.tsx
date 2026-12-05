import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { VentureWhatNow } from "@/components/venture-what-now";
import { buttonVariants } from "@/components/ui/button";
import { getStatus } from "@/lib/venture";
import { loadPhaseData } from "@/lib/phase-data";
import { PHASES, type Tag } from "@/method/blueprint";
import { Matrix, type MatrixRow } from "./matrix";
import { BlockSummaries } from "@/components/block-summaries";
import type { BlockSummary } from "@/lib/consolidate";

export default async function MatrixPage({ params, searchParams }: { params: Promise<{ ventureId: string; n: string }>; searchParams: Promise<{ ronda?: string }> }) {
  const { ventureId, n } = await params;
  const phaseNumber = Number(n);
  if (!PHASES[phaseNumber]) notFound();
  const s = await getStatus(ventureId);
  const { supabase, user, venture, phases, role } = s;
  if (!role) redirect(`/i/${ventureId}`);
  const phase = phases.find((p) => p.phase_number === phaseNumber);
  if (!phase) notFound();
  const canSee = phase.published_round > 0 || (phase.status === "consolidating" && role === "consolidator");
  if (!canSee) {
    return (
      <>
        <VentureWhatNow ventureId={ventureId} />
        <p className="rounded-xl border bg-card p-4">La matriz de esta fase aún no está publicada. Las respuestas son ciegas hasta entonces.</p>
      </>
    );
  }
  const sp = await searchParams;
  const visibleRound = phase.status === "consolidating" && role === "consolidator" ? phase.round : phase.published_round;
  const round = Math.min(Number(sp.ronda) || visibleRound, visibleRound);
  const data = await loadPhaseData(supabase, ventureId, phaseNumber, round);
  const [{ data: rows }, { data: stars }, { data: gates }, { data: votes }, { data: tasks }, { data: docs }, { data: members }, { data: earlier }] = await Promise.all([
    supabase.from("consolidation_rows").select("*").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("matrix_stars").select("question_id, user_id").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("content_gate_items").select("id, text").eq("version_id", venture.content_version_id!).eq("phase_number", phaseNumber).order("position"),
    supabase.from("gate_votes").select("gate_item_id, user_id, accepted, comment").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", phase.round),
    supabase.from("tasks").select("id, title, status, due_date, assignee_text, venture_members(full_name)").eq("venture_id", ventureId).eq("phase_number", phaseNumber),
    supabase.from("consolidated_docs").select("kind, data, source").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", round),
    supabase.from("venture_members").select("user_id, full_name").eq("venture_id", ventureId).eq("status", "active"),
    round > 1 ? supabase.from("consolidation_rows").select("question_id, agreement, status").eq("venture_id", ventureId).eq("phase_number", phaseNumber).lt("round", round) : Promise.resolve({ data: [] }),
  ]);

  const matrixRows: MatrixRow[] = data.questions.map((q) => {
    const r = rows?.find((x) => x.question_id === q.id);
    return {
      id: q.id, prompt: q.prompt, section: q.section, status: r?.status ?? "incompleto", difference_kind: r?.difference_kind ?? null,
      agreement: r?.agreement ?? null, candidate: r?.candidate_agreement ?? null, confirmed: !!r?.confirmed_by,
      answers: data.people.map((p) => {
        const a = data.answers.find((x) => x.question_id === q.id && x.user_id === p.user_id);
        return { name: p.name, body: a?.body ?? "", tag: (a?.tag ?? null) as Tag | null, evidence: a?.evidence ?? "", pending: a?.pending_data ?? "", methods: a?.methods ?? [] };
      }),
      stars: (stars ?? []).filter((x) => x.question_id === q.id).length,
      myStar: !!stars?.some((x) => x.question_id === q.id && x.user_id === user.id),
    };
  });
  const isParticipant = data.people.some((p) => p.user_id === user.id);
  const nameOf = (uid: string) => members?.find((m) => m.user_id === uid)?.full_name ?? "";

  return (
    <>
      <VentureWhatNow ventureId={ventureId} />
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-bold text-blue">Matriz{round > 1 ? ` · ronda ${round}` : ""}{phase.status === "consolidating" ? " · vista previa del Consolidador (aún no publicada)" : ""}</p>
          <h1 className="text-2xl font-black text-navy">{PHASES[phaseNumber].title}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: visibleRound }, (_, i) => i + 1).filter(() => visibleRound > 1).map((r) => (
            <Link key={r} href={`?ronda=${r}`} className={buttonVariants({ variant: r === round ? "default" : "outline", size: "sm" })}>Ronda {r}</Link>
          ))}
          <Link href={`/i/${ventureId}/fase/${phaseNumber}/acta`} className={buttonVariants({ variant: "outline", size: "sm" })}>Exportar</Link>
        </div>
      </div>
      {(earlier?.length ?? 0) > 0 && (
        <details className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer font-bold">Lo acordado en rondas anteriores (queda atrás)</summary>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {earlier!.filter((e) => e.agreement).map((e) => <li key={e.question_id}>{data.questions.find((q) => q.id === e.question_id)?.prompt ?? "Pregunta"} → {e.agreement}</li>)}
          </ul>
        </details>
      )}
      {(() => {
        const pr = docs?.find((d) => d.kind === "press_release_v1")?.data as { fields?: Record<string, string> } | undefined;
        return pr?.fields ? (
          <details className="rounded-xl border border-gold/40 bg-card p-4" open>
            <summary className="cursor-pointer font-black text-navy">Comunicado de prensa consolidado v1</summary>
            <div className="mt-2 space-y-1 text-sm">{Object.entries(pr.fields).filter(([, v]) => v).map(([k, v]) => <p key={k} className="whitespace-pre-wrap">{v}</p>)}</div>
          </details>
        ) : null;
      })()}
      {(() => {
        const bs = docs?.find((d) => d.kind === "block_summaries");
        return bs ? <BlockSummaries items={(bs.data.items ?? []) as BlockSummary[]} source={(bs as { source?: string }).source ?? "auto"} /> : null;
      })()}
      <Matrix
        ventureId={ventureId}
        phase={phaseNumber}
        round={round}
        currentRound={phase.round}
        rows={matrixRows}
        people={data.people.map((p) => p.name)}
        blocks={data.blocks.map((b) => ({ id: b.id, type: b.block_type, title: b.title, config: b.config, responses: data.blockResponses.filter((r) => r.block_id === b.id).map((r) => ({ name: nameOf(r.user_id), data: r.data })) }))}
        coherence={(docs?.find((d) => d.kind === "coherence")?.data.items ?? []) as { press_release_quote: string; answer_quote: string; who: string; note: string }[]}
        tasks={(tasks ?? []).map((t) => ({ id: t.id, title: t.title, status: t.status, due: t.due_date, who: (t.venture_members as unknown as { full_name: string } | null)?.full_name ?? t.assignee_text ?? "Sin responsable" }))}
        gate={(gates ?? []).map((g) => ({
          id: g.id, text: g.text,
          votes: (votes ?? []).filter((v) => v.gate_item_id === g.id).map((v) => ({ name: nameOf(v.user_id), accepted: v.accepted, comment: v.comment })),
          mine: votes?.find((v) => v.gate_item_id === g.id && v.user_id === user.id) ?? null,
        }))}
        canVote={phase.status === "published" && isParticipant && round === phase.round}
        canStar={phase.status === "published" && round === phase.round}
      />
    </>
  );
}
