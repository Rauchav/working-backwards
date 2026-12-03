import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isOwnerEmail } from "@/lib/owner";

export type Venture = {
  id: string; name: string; status: string; is_test: boolean; ai_mock: boolean; time_offset_hours: number;
  join_code: string | null; video_link: string | null; min_committed: number; decision: string | null;
  content_version_id: string | null; created_by: string; theme: { primary?: string; accent?: string; font?: string; logoUrl?: string };
  brief: Record<string, string>;
};
export type Member = {
  id: string; venture_id: string; user_id: string; role: "consolidator" | "facilitator" | "partner" | null;
  status: "pending" | "active" | "rejected"; full_name: string | null; email: string | null; whatsapp: string | null;
  city: string | null; timezone: string | null; onboarding_step: number; quiz_passed_at: string | null;
  calendar_accepted_at: string | null; calendar_change_request: string | null; role_change_request: string | null;
  committed_at: string | null; commitment_name: string | null; created_at: string;
};
export type Phase = {
  id: string; venture_id: string; phase_number: number; status: "locked" | "open" | "consolidating" | "published" | "closed";
  round: number; published_round: number; round_question_ids: string[] | null; opens_at: string | null; due_at: string | null;
  meeting_at: string | null; matrix_published_at: string | null; closed_at: string | null; close_reason: string | null; forced_close: boolean;
};

/** Everything a venture page needs about the viewer. Cached per request. */
export const getVentureContext = cache(async (ventureId: string) => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: venture } = await supabase.from("ventures").select("*").eq("id", ventureId).maybeSingle<Venture>();
  if (!venture) notFound();
  const [{ data: me }, { data: phases }] = await Promise.all([
    supabase.from("venture_members").select("*").eq("venture_id", ventureId).eq("user_id", user.id).maybeSingle<Member>(),
    supabase.from("venture_phases").select("*").eq("venture_id", ventureId).order("phase_number").returns<Phase[]>(),
  ]);
  const isOwner = venture.created_by === user.id && isOwnerEmail(user.email);
  const active = me?.status === "active";
  return {
    supabase, user, venture, me: me ?? null, phases: phases ?? [], isOwner,
    role: active ? me!.role : null,
    tz: me?.timezone || "UTC",
    onboarded: !!me?.committed_at,
  };
});
export type VentureContext = Awaited<ReturnType<typeof getVentureContext>>;

/** Current phase = first not closed. */
export const currentPhase = (phases: Phase[]) => phases.find((p) => p.status !== "closed") ?? null;

export const fmtDate = (iso: string | null | undefined, tz: string, withTime = true) =>
  iso
    ? new Intl.DateTimeFormat("es", {
        timeZone: tz, weekday: "short", day: "numeric", month: "short",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      }).format(new Date(iso))
    : "sin fecha";

/** Counts needed by the "¿Qué hago ahora?" card. */
export const getStatus = cache(async (ventureId: string) => {
  const ctx = await getVentureContext(ventureId);
  const { supabase, user, venture, phases } = ctx;
  const cur = currentPhase(phases);
  const [{ data: summary }, mySubmitted, myVotes] = await Promise.all([
    supabase.rpc("venture_summary", { v: ventureId }).maybeSingle<{ active: number; pending: number; committed: number }>(),
    cur
      ? supabase.from("answers").select("id", { count: "exact", head: true }).eq("venture_id", ventureId)
          .eq("phase_number", cur.phase_number).eq("round", cur.round).eq("user_id", user.id).not("submitted_at", "is", null)
      : Promise.resolve({ count: 0 }),
    cur
      ? supabase.from("gate_votes").select("id", { count: "exact", head: true }).eq("venture_id", ventureId)
          .eq("phase_number", cur.phase_number).eq("round", cur.round).eq("user_id", user.id)
      : Promise.resolve({ count: 0 }),
  ]);
  return {
    ...ctx,
    cur,
    committedCount: summary?.committed ?? 0,
    pendingApprovals: summary?.pending ?? 0,
    scheduleSet: phases.length === 6 && phases.every((p) => p.opens_at && p.due_at && p.meeting_at),
    submitted: (mySubmitted.count ?? 0) > 0,
    votedGate: (myVotes.count ?? 0) > 0,
    venture,
  };
});
