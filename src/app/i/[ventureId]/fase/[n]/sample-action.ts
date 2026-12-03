"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import { fillSample } from "@/lib/sample-fill";

/** Test ideas only: fills the current user's answers of the open phase with example answers. */
export async function fillWithSample(ventureId: string, phase: number): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: v } = await supabase.from("ventures").select("is_test").eq("id", ventureId).single();
  const { data: me } = await supabase.rpc("is_member", { v: ventureId });
  if (!user || !v?.is_test || !me) return { ok: false, error: "Solo disponible en ideas de prueba." };
  await fillSample(createAdminClient(), ventureId, phase, [user.id], { submit: false });
  revalidatePath(`/i/${ventureId}`, "layout");
  return { ok: true };
}
