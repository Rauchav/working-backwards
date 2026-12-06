import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { VentureWhatNow } from "@/components/venture-what-now";
import { buttonVariants } from "@/components/ui/button";
import { fmtDate, getVentureContext } from "@/lib/venture";
import { PHASES, onlyMethods } from "@/method/blueprint";
import { loadTaskResults } from "@/lib/phase-data";
import { Wizard, type WizardAnswer, type WizardBlock, type WizardQuestion } from "./wizard";

export default async function PhasePage({ params }: { params: Promise<{ ventureId: string; n: string }> }) {
  const { ventureId, n } = await params;
  const phaseNumber = Number(n);
  const spec = PHASES[phaseNumber];
  if (!spec) notFound();
  const { supabase, user, venture, phases, role, onboarded, tz } = await getVentureContext(ventureId);
  if (!role || !onboarded) redirect(`/i/${ventureId}`);
  const phase = phases.find((p) => p.phase_number === phaseNumber);
  if (!phase || phase.status === "locked") redirect(`/i/${ventureId}`);

  if (phase.status !== "open") {
    return (
      <>
        <VentureWhatNow ventureId={ventureId} />
        <h1 className="text-2xl font-black text-navy">{spec.title}</h1>
        <p>Las respuestas de esta fase ya están cerradas.</p>
        <div className="flex flex-wrap gap-2">
          {phase.published_round > 0 && <Link className={buttonVariants({ variant: "gold", size: "lg" })} href={`/i/${ventureId}/fase/${phaseNumber}/matriz`}>Ver la matriz</Link>}
          {role === "consolidator" && <Link className={buttonVariants({ variant: "outline", size: "lg" })} href={`/i/${ventureId}/fase/${phaseNumber}/panel`}>Panel del Consolidador</Link>}
        </div>
      </>
    );
  }

  const versionId = venture.content_version_id!;
  const [{ data: qs }, { data: mine }, { data: blocks }, { data: myBlocks }, prev] = await Promise.all([
    supabase.from("content_questions").select("id, section, code, prompt, why, good_example, bad_example").eq("version_id", versionId).eq("phase_number", phaseNumber).order("position"),
    supabase.from("answers").select("question_id, round, body, tag, evidence, pending_data, methods, submitted_at").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("user_id", user.id),
    phase.round === 1
      ? supabase.from("content_blocks").select("id, block_type, title, instructions, config").eq("version_id", versionId).eq("phase_number", phaseNumber).order("position")
      : Promise.resolve({ data: [] }),
    supabase.from("block_responses").select("block_id, data").eq("venture_id", ventureId).eq("phase_number", phaseNumber).eq("round", phase.round).eq("user_id", user.id),
    previousAgreements(supabase, ventureId, versionId, phaseNumber),
  ]);

  const qsRound = (qs ?? []).filter((q) => !phase.round_question_ids || phase.round_question_ids.includes(q.id));
  const results = phase.round > 1 ? await loadTaskResults(supabase, ventureId, qsRound.map((q) => q.id)) : [];
  const questions: WizardQuestion[] = qsRound.map((q) => ({ ...q, results: results.filter((t) => t.question_id === q.id) }));
  const answers: Record<string, WizardAnswer> = {};
  for (const q of questions) {
    const cur = mine?.find((a) => a.question_id === q.id && a.round === phase.round);
    const before = mine?.filter((a) => a.question_id === q.id && a.round < phase.round).sort((x, y) => y.round - x.round)[0];
    answers[q.id] = {
      body: cur?.body ?? before?.body ?? "", tag: cur?.tag ?? before?.tag ?? null,
      evidence: cur?.evidence ?? before?.evidence ?? "", pending_data: cur?.pending_data ?? before?.pending_data ?? "",
      methods: onlyMethods(cur?.methods ?? before?.methods),
    };
  }
  const { data: submittedRpc } = await supabase.rpc("has_submitted", { v: ventureId, p: phaseNumber, r: phase.round, u: user.id });
  const submitted = !!submittedRpc;
  const wb: WizardBlock[] = (blocks ?? []).map((b) => ({ ...b, data: myBlocks?.find((r) => r.block_id === b.id)?.data ?? null }));

  return (
    <>
      <div>
        <p className="text-sm font-bold text-blue">{venture.name}{phase.round > 1 ? ` · ronda ${phase.round} (solo lo pendiente)` : ""}</p>
        <h1 className="text-2xl font-black text-navy">{spec.title}</h1>
        <p className="text-sm text-muted-foreground">Fecha límite: <strong>{fmtDate(phase.due_at, tz)}</strong> · {spec.objective}</p>
      </div>
      <Wizard
        ventureId={ventureId}
        ideaName={venture.name}
        phase={phaseNumber}
        round={phase.round}
        questions={questions}
        initialAnswers={answers}
        blocks={wb}
        agreements={prev}
        submitted={submitted}
        isTest={venture.is_test}
      />
    </>
  );
}

async function previousAgreements(supabase: Awaited<ReturnType<typeof getVentureContext>>["supabase"], ventureId: string, versionId: string, n: number) {
  if (n === 0) return { pressV1: [] as string[], gate: [], agreements: [] };
  const [{ data: gate }, { data: rows }] = await Promise.all([
    supabase.from("content_gate_items").select("text").eq("version_id", versionId).eq("phase_number", n - 1).order("position"),
    supabase.from("consolidation_rows").select("agreement, candidate_agreement, status, question_id, content_questions(prompt)")
      .eq("venture_id", ventureId).eq("phase_number", n - 1).not("agreement", "is", null),
  ]);
  let pressV1: string[] = [];
  if (n === 5) {
    const { data: pr } = await supabase.from("consolidated_docs").select("data").eq("venture_id", ventureId).eq("phase_number", 1).eq("kind", "press_release_v1").order("round", { ascending: false }).limit(1).maybeSingle();
    pressV1 = Object.values((pr?.data as { fields?: Record<string, string> })?.fields ?? {}).filter(Boolean);
  }
  return {
    pressV1,
    gate: (gate ?? []).map((g) => g.text as string),
    agreements: (rows ?? []).map((r) => ({
      question: (r.content_questions as unknown as { prompt: string } | null)?.prompt ?? "",
      agreement: r.agreement as string,
    })),
  };
}
