// Consolidator agent, one small step per request (fits the Vercel time limit; resumable via ai_runs).
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { friendly } from "@/lib/action-result";
import { aiMocked, monthlyBudget, monthlySpend } from "@/lib/ai/claude";
import { runNextStep, STEP_LABELS } from "@/lib/ai/consolidator";
import { REPORT_LABELS, runReportStep } from "@/lib/ai/final-report";

export const maxDuration = 60;

const Body = z.object({
  ventureId: z.string().uuid(), phase: z.number().int().min(0).max(5), runId: z.string().uuid().optional(),
  kind: z.enum(["consolidation", "final_report"]).default("consolidation"),
});

export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Petición no válida." }, { status: 400 });
  const { ventureId, runId, kind } = parsed.data;
  const report = kind === "final_report";
  const phase = report ? 5 : parsed.data.phase;
  const LABELS = report ? REPORT_LABELS : STEP_LABELS;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sesión vencida." }, { status: 401 });
  const { data: role } = await supabase.rpc("my_role", { v: ventureId });
  if (role !== "consolidator") return NextResponse.json({ error: "Solo el Consolidador puede consolidar." }, { status: 403 });
  const db = createAdminClient();

  if (!runId) {
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await db.from("ai_runs").select("*", { count: "exact", head: true }).eq("created_by", user.id).gte("created_at", since);
    if ((count ?? 0) >= 3) return NextResponse.json({ error: "Demasiados intentos seguidos. Espera un minuto." }, { status: 429 });
    const { data: v } = await db.from("ventures").select("ai_mock").eq("id", ventureId).single();
    const mock = aiMocked(!!v?.ai_mock);
    if (!mock && (await monthlySpend()) >= monthlyBudget())
      return NextResponse.json({ error: "Se alcanzó el tope de gasto mensual de IA. Usa “Consolidar sin IA” o sube AI_MONTHLY_BUDGET_USD." }, { status: 402 });
    const { data: ph } = await db.from("venture_phases").select("status, round").eq("venture_id", ventureId).eq("phase_number", phase).single();
    if (report) {
      if (ph?.status !== "published") return NextResponse.json({ error: "El informe final se genera con la matriz de la Fase 5 publicada." }, { status: 409 });
    } else if (ph?.status === "open") {
      const { error } = await supabase.rpc("start_consolidation", { v: ventureId, p: phase });
      if (error) return NextResponse.json({ error: (friendly(error) as { error: string }).error }, { status: 409 });
    } else if (ph?.status !== "consolidating" && ph?.status !== "published") {
      return NextResponse.json({ error: "La fase no está en etapa de consolidación." }, { status: 409 });
    }
    // published: re-running refreshes the proposals; rows a person confirmed are never overwritten
    const { data: run, error } = await db.from("ai_runs").insert({
      venture_id: ventureId, phase_number: phase, round: ph!.round, status: "running", mock, created_by: user.id, steps: { labels: LABELS }, kind,
    }).select("id").single();
    if (error) return NextResponse.json({ error: "No se pudo iniciar." }, { status: 500 });
    return NextResponse.json({ runId: run.id, step: 0, done: false, labels: LABELS, mock });
  }

  const { data: run } = await db.from("ai_runs").select("*").eq("id", runId).eq("venture_id", ventureId).single();
  if (!run) return NextResponse.json({ error: "Corrida no encontrada." }, { status: 404 });
  if (run.status === "done") return NextResponse.json({ runId, step: run.step, done: true, labels: LABELS });
  try {
    const out = run.kind === "final_report" ? await runReportStep(db, run) : await runNextStep(db, run);
    return NextResponse.json({ runId, ...out, labels: LABELS });
  } catch (e) {
    console.error("consolidate step failed", runId, (e as Error).message.slice(0, 200)); // never log answer texts
    await db.from("ai_runs").update({ status: "error", error: "Falló un paso; puedes reanudar." }).eq("id", runId);
    return NextResponse.json({ error: "Falló un paso. Pulsa “Reanudar”." }, { status: 500 });
  }
}
