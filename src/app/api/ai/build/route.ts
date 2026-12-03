// Builder agent, one phase per request (resumable via builder_runs).
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isOwnerEmail } from "@/lib/owner";
import { aiMocked, monthlyBudget, monthlySpend } from "@/lib/ai/claude";
import { BUILD_STEPS, runBuilderStep } from "@/lib/ai/builder";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const body = z.object({ ventureId: z.string().uuid() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Petición no válida." }, { status: 400 });
  const { ventureId } = body.data;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !isOwnerEmail(user.email)) return NextResponse.json({ error: "Solo el propietario." }, { status: 403 });
  const db = createAdminClient();
  const { data: v } = await db.from("ventures").select("created_by, status, ai_mock").eq("id", ventureId).single();
  if (!v || v.created_by !== user.id) return NextResponse.json({ error: "Idea no encontrada." }, { status: 404 });

  let { data: run } = await db.from("builder_runs").select("*").eq("venture_id", ventureId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!run) {
    const { count } = await db.from("venture_content_versions").select("*", { count: "exact", head: true }).eq("venture_id", ventureId);
    if (count) return NextResponse.json({ done: true, step: BUILD_STEPS.length, labels: BUILD_STEPS });
    const mock = aiMocked(!!v.ai_mock);
    if (!mock && (await monthlySpend()) >= monthlyBudget()) {
      return NextResponse.json({ error: "Se alcanzó el tope de gasto mensual de IA (AI_MONTHLY_BUDGET_USD)." }, { status: 402 });
    }
    ({ data: run } = await db.from("builder_runs").insert({ venture_id: ventureId, status: "running", mock, created_by: user.id }).select("*").single());
  }
  if (run!.status === "done") return NextResponse.json({ done: true, step: run!.step, labels: BUILD_STEPS });
  try {
    const r = await runBuilderStep(db, run!);
    return NextResponse.json({ ...r, labels: BUILD_STEPS, mock: run!.mock });
  } catch (e) {
    console.error("builder step failed", ventureId, (e as Error).message.slice(0, 200));
    await db.from("builder_runs").update({ status: "error", error: "Falló un paso; puedes reanudar." }).eq("id", run!.id);
    return NextResponse.json({ error: "Falló un paso. Pulsa “Reanudar”." }, { status: 500 });
  }
}
