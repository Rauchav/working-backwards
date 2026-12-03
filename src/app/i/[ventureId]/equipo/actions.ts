"use server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";
import type { ActionResult } from "@/lib/action-result";

export async function sendInvitations(ventureId: string, raw: string): Promise<ActionResult> {
  const emails = [...new Set(raw.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const bad = emails.filter((e) => !z.string().email().safeParse(e).success);
  if (bad.length) return { ok: false, error: `Correos no válidos: ${bad.join(", ")}` };
  if (emails.length > 20) return { ok: false, error: "Máximo 20 invitaciones a la vez." };
  const supabase = await createClient();
  // RLS: only someone who can read the idea gets its join code; role check below
  const { data: v } = await supabase.from("ventures").select("join_code, created_by").eq("id", ventureId).single();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: role } = await supabase.rpc("my_role", { v: ventureId });
  if (!v?.join_code || (role !== "consolidator" && v.created_by !== user?.id)) return { ok: false, error: "No tienes permiso para invitar." };
  await notify.toEmails(ventureId, emails, "invitation", {}, `/unirse/${v.join_code}`);
  return { ok: true };
}
