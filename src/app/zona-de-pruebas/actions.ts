"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isOwnerEmail } from "@/lib/owner";
import { executeReset, planReset } from "@/lib/reset";
import type { ActionResult } from "@/lib/action-result";

export async function deleteTestIdeas(confirm?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !isOwnerEmail(user.email)) return { ok: false, error: "Solo el propietario." };
  if (confirm !== "ELIMINAR PRUEBAS") return { ok: false, error: "Escribe exactamente ELIMINAR PRUEBAS." };
  const db = createAdminClient();
  const owners = (process.env.OWNER_EMAILS ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  const plan = await planReset(db, "tests", owners);
  await executeReset(db, plan, { id: user.id, mode: "tests" });
  revalidatePath("/", "layout");
  return { ok: true, data: plan.ventures.length };
}
