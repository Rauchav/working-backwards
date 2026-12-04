"use server";
// Test-idea tools (is_test only): fill every participant with example answers, jump past the deadline.
import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import { fillSample } from "@/lib/sample-fill";

async function guard(ventureId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: v } = await supabase.from("ventures").select("is_test, created_by").eq("id", ventureId).single();
  const { data: role } = await supabase.rpc("my_role", { v: ventureId });
  return !!v?.is_test && (role === "consolidator" || v.created_by === user?.id);
}

export async function fillAllWithSample(ventureId: string, phase: number): Promise<ActionResult> {
  if (!(await guard(ventureId))) return { ok: false, error: "Solo en ideas de prueba." };
  const db = createAdminClient();
  const { data: ms } = await db.from("venture_members").select("user_id").eq("venture_id", ventureId).eq("status", "active").not("committed_at", "is", null);
  await fillSample(db, ventureId, phase, (ms ?? []).map((m) => m.user_id), { submit: true });
  revalidatePath(`/i/${ventureId}`, "layout");
  return { ok: true };
}

/** Moves the idea's clock past the current phase deadline. */
export async function skipDeadline(ventureId: string, phase: number): Promise<ActionResult> {
  if (!(await guard(ventureId))) return { ok: false, error: "Solo en ideas de prueba." };
  const db = createAdminClient();
  const { data: ph } = await db.from("venture_phases").select("due_at").eq("venture_id", ventureId).eq("phase_number", phase).single();
  if (!ph?.due_at) return { ok: false, error: "La fase no tiene fecha límite." };
  const hours = Math.max(0, Math.ceil((Date.parse(ph.due_at) - Date.now()) / 3600_000) + 1);
  await db.from("ventures").update({ time_offset_hours: hours }).eq("id", ventureId);
  await db.from("audit_log").insert({ venture_id: ventureId, action: "test.skip_deadline", detail: { phase, hours } });
  revalidatePath(`/i/${ventureId}`, "layout");
  return { ok: true };
}

/** Test ideas run the agents in simulated mode by default; this switches this idea to real Claude (with cost). */
export async function setRealAi(ventureId: string, real: boolean): Promise<ActionResult> {
  if (!(await guard(ventureId))) return { ok: false, error: "Solo en ideas de prueba." };
  const db = createAdminClient();
  await db.from("ventures").update({ ai_mock: !real }).eq("id", ventureId);
  await db.from("audit_log").insert({ venture_id: ventureId, action: "test.real_ai", detail: { real } });
  revalidatePath(`/i/${ventureId}`, "layout");
  return { ok: true };
}
