"use server";
// Server actions for a venture. All run as the signed-in user: RLS + SQL functions enforce permissions.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { validateSchedule, type ScheduleRow } from "@/lib/schedule";
import { notify } from "@/lib/notify";

import { friendly, type ActionResult } from "@/lib/action-result";
export type { ActionResult };

const done = async (ventureId: string, error: { message: string } | null) => {
  revalidatePath(`/i/${ventureId}`, "layout");
  return friendly(error);
};

// ───────── onboarding (own row) ─────────
const ProfileSchema = z.object({
  full_name: z.string().trim().min(3, "Escribe tu nombre completo."),
  email: z.string().trim().email(),
  whatsapp: z.string().trim().min(6, "Escribe tu WhatsApp con código de país."),
  city: z.string().trim().min(2, "Escribe tu ciudad."),
  timezone: z.string().trim().min(2),
});

export async function saveProfile(ventureId: string, input: unknown): Promise<ActionResult> {
  const r = ProfileSchema.safeParse(input);
  if (!r.success) return { ok: false, error: r.error.issues[0].message };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión vencida." };
  await supabase.from("profiles").update(r.data).eq("id", user.id);
  const { error } = await supabase.from("venture_members").update({ ...r.data, onboarding_step: 2 })
    .eq("venture_id", ventureId).eq("user_id", user.id);
  return done(ventureId, error);
}

export async function chooseRole(ventureId: string, role: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("choose_role", { v: ventureId, r: role });
  if (!error) await setStep(ventureId, 3);
  return done(ventureId, error);
}

export async function requestRoleChange(ventureId: string, text: string): Promise<ActionResult> {
  return updateMe(ventureId, { role_change_request: text.trim() || null });
}

export async function setStep(ventureId: string, step: number): Promise<ActionResult> {
  return updateMe(ventureId, { onboarding_step: step });
}

export async function passQuiz(ventureId: string): Promise<ActionResult> {
  return updateMe(ventureId, { quiz_passed_at: new Date().toISOString(), onboarding_step: 4 });
}

export async function answerCalendar(ventureId: string, accept: boolean, comment: string): Promise<ActionResult> {
  if (!accept && !comment.trim()) return { ok: false, error: "Escribe qué cambio pides." };
  const r = await updateMe(ventureId, accept
    ? { calendar_accepted_at: new Date().toISOString(), calendar_change_request: null, onboarding_step: 6 }
    : { calendar_change_request: comment.trim(), onboarding_step: 6 });
  if (!accept && r.ok) await notify.toRole(ventureId, "consolidator", "calendar_change", { comment: comment.trim() });
  return r;
}

export async function commit(ventureId: string, checks: boolean[], name: string): Promise<ActionResult> {
  if (checks.length !== 5 || checks.some((c) => !c)) return { ok: false, error: "Marca las 5 casillas." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión vencida: vuelve a entrar." };
  const { data: me } = await supabase.from("venture_members").select("full_name").eq("venture_id", ventureId).eq("user_id", user.id).maybeSingle();
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  if (!me?.full_name || norm(name) !== norm(me.full_name)) return { ok: false, error: "Escribe tu nombre completo tal como lo registraste." };
  return updateMe(ventureId, { committed_at: new Date().toISOString(), commitment_name: name.trim(), onboarding_step: 7 });
}

async function updateMe(ventureId: string, patch: Record<string, unknown>): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión vencida." };
  const { error } = await supabase.from("venture_members").update(patch).eq("venture_id", ventureId).eq("user_id", user.id);
  return done(ventureId, error);
}

// ───────── Consolidator / owner ─────────
export async function approveMember(ventureId: string, memberId: string, approve: boolean): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_member", { member: memberId, approve });
  if (!error && approve) await notify.toMember(memberId, "member_approved", {});
  return done(ventureId, error);
}

export async function assignRole(ventureId: string, memberId: string, role: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_role", { member: memberId, r: role });
  return done(ventureId, error);
}

export async function rotateCode(ventureId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("rotate_join_code", { v: ventureId });
  return done(ventureId, error);
}

export async function saveSettings(ventureId: string, video: string, minCommitted: number): Promise<ActionResult> {
  if (video && !/^https?:\/\//.test(video)) return { ok: false, error: "El enlace de videollamada debe empezar con https://" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_venture_settings", { v: ventureId, video, min_part: minCommitted });
  return done(ventureId, error);
}

export async function saveSchedule(ventureId: string, rows: ScheduleRow[], required: number | null): Promise<ActionResult> {
  const errors = validateSchedule(rows, required);
  if (errors.length) return { ok: false, error: errors.join(" ") };
  const supabase = await createClient();
  for (const r of rows) {
    const { error } = await supabase.rpc("set_phase_schedule", {
      v: ventureId, p: r.phase_number, opens: r.opens_at || null, due: r.due_at || null, meeting: r.meeting_at || null,
    });
    if (error) return friendly(error);
  }
  // calendar changed: everyone re-confirms
  await notify.toAll(ventureId, "calendar_updated", {});
  return done(ventureId, null);
}

export async function openPhase(ventureId: string, phase: number): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_phase", { v: ventureId, p: phase });
  if (!error) await notify.toAll(ventureId, "phase_opened", { phase });
  return done(ventureId, error);
}
