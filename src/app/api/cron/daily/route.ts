// Daily job (Vercel Cron): deadline reminders at 72/48/24 h; tasks due in 2 days or overdue (owner + Consolidator). Protected by CRON_SECRET.
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";

export const maxDuration = 60;
const H = 3600_000;

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const now = Date.now();
  let reminders = 0, taskAlerts = 0;

  // 1. Deadline reminders for open phases (once per bucket: 72, 48, 24 h)
  const { data: phases } = await db.from("venture_phases").select("venture_id, phase_number, round, due_at, ventures(time_offset_hours, status)").eq("status", "open").not("due_at", "is", null);
  for (const p of phases ?? []) {
    const offset = ((p.ventures as unknown as { time_offset_hours: number })?.time_offset_hours ?? 0) * H;
    const left = (Date.parse(p.due_at!) - (now + offset)) / H;
    const bucket = left <= 0 ? null : left <= 24 ? 24 : left <= 48 ? 48 : left <= 72 ? 72 : null;
    if (!bucket) continue;
    const { data: prog } = await db.from("venture_members").select("user_id").eq("venture_id", p.venture_id).eq("status", "active").not("committed_at", "is", null);
    const [{ data: subs }, { data: bsubs }] = await Promise.all([
      db.from("answers").select("user_id").eq("venture_id", p.venture_id).eq("phase_number", p.phase_number).eq("round", p.round).not("submitted_at", "is", null),
      db.from("block_responses").select("user_id").eq("venture_id", p.venture_id).eq("phase_number", p.phase_number).eq("round", p.round).not("submitted_at", "is", null),
    ]);
    const submitted = new Set([...(subs ?? []), ...(bsubs ?? [])].map((s) => s.user_id));
    const missing = (prog ?? []).map((m) => m.user_id).filter((u) => !submitted.has(u));
    const since = new Date(now - 30 * H).toISOString();
    const { data: sent } = await db.from("notifications").select("user_id").eq("venture_id", p.venture_id).eq("kind", "reminder").gte("created_at", since);
    const already = new Set((sent ?? []).map((s) => s.user_id));
    const targets = missing.filter((u) => !already.has(u));
    if (targets.length) {
      await notify.toUsers(p.venture_id, targets, "reminder", { phase: p.phase_number, hours: bucket }, `/fase/${p.phase_number}`);
      reminders += targets.length;
    }
  }

  // 2. Tasks due within 2 days or overdue: to the owner and to the Consolidator (once per task per day)
  const soon = new Date(now + 2 * 24 * H).toISOString().slice(0, 10);
  const today = new Date(now).toISOString().slice(0, 10);
  const { data: tasks } = await db.from("tasks").select("id, venture_id, title, due_date, assignee_text, venture_members(user_id, full_name)")
    .in("status", ["todo", "doing"]).lte("due_date", soon);
  const since = new Date(now - 20 * H).toISOString();
  for (const t of tasks ?? []) {
    const owner = t.venture_members as unknown as { user_id: string; full_name: string | null } | null;
    const { data: cons } = await db.from("venture_members").select("user_id").eq("venture_id", t.venture_id).eq("role", "consolidator").eq("status", "active");
    const targets = [...new Set([owner?.user_id, ...(cons ?? []).map((c) => c.user_id)].filter((x): x is string => !!x))];
    const { data: sent } = await db.from("notifications").select("user_id").in("user_id", targets).eq("kind", "task_due")
      .like("body", `%${t.title.replace(/[%_]/g, "")}%`).gte("created_at", since);
    const fresh = targets.filter((u) => !(sent ?? []).some((x) => x.user_id === u));
    if (!fresh.length) continue;
    await notify.toUsers(t.venture_id, fresh, "task_due", { title: t.title, due: t.due_date, late: t.due_date! < today, who: owner?.full_name ?? t.assignee_text ?? "sin responsable" }, "/tareas");
    taskAlerts += fresh.length;
  }
  return NextResponse.json({ ok: true, reminders, taskAlerts });
}
