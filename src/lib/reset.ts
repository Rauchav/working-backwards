// Data reset (test ideas or everything). Service-role client. Never touches the schema, the code,
// or OWNER_EMAILS accounts. Used by the "Zona de pruebas" and by `npm run reset:data`.
import type { SupabaseClient } from "@supabase/supabase-js";

export const VENTURE_TABLES = [
  "ventures", "venture_members", "venture_content_versions", "content_phases", "content_questions", "content_gate_items",
  "content_blocks", "content_glossary", "venture_phases", "answers", "answers_history", "block_responses", "consolidation_rows",
  "consolidated_docs", "gate_votes", "tasks", "matrix_stars", "ai_runs", "builder_runs", "notifications", "audit_log",
] as const;

export type ResetPlan = {
  ventures: { id: string; name: string; is_test: boolean }[];
  users: { id: string; email: string }[];
  files: string[];
  counts: Record<string, number>;
};

async function allUsers(db: SupabaseClient) {
  const out: { id: string; email?: string }[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    out.push(...data.users);
    if (data.users.length < 1000) return out;
  }
}

async function listFiles(db: SupabaseClient, bucket: string, prefix: string): Promise<string[]> {
  const { data } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
  const out: string[] = [];
  for (const f of data ?? []) {
    const path = `${prefix}/${f.name}`;
    if (f.id) out.push(`${bucket}:${path}`);
    else out.push(...(await listFiles(db, bucket, path))); // folder
  }
  return out;
}

export async function planReset(db: SupabaseClient, mode: "tests" | "all", ownerEmails: string[]): Promise<ResetPlan> {
  const owners = new Set(ownerEmails.map((e) => e.toLowerCase()));
  const { data: all } = await db.from("ventures").select("id, name, is_test, created_by");
  const ventures = (all ?? []).filter((v) => mode === "all" || v.is_test).map(({ id, name, is_test }) => ({ id, name, is_test }));
  const ids = ventures.map((v) => v.id);
  const users = await allUsers(db);
  let doomed: typeof users;
  if (mode === "all") {
    doomed = users.filter((u) => !owners.has((u.email ?? "").toLowerCase()));
  } else {
    // accounts that belong ONLY to test ideas (never owners, never creators of a kept idea)
    const { data: members } = await db.from("venture_members").select("user_id, venture_id");
    const kept = new Set((members ?? []).filter((m) => !ids.includes(m.venture_id)).map((m) => m.user_id));
    const inTests = new Set((members ?? []).filter((m) => ids.includes(m.venture_id)).map((m) => m.user_id));
    const creators = new Set((all ?? []).filter((v) => !ids.includes(v.id)).map((v) => v.created_by));
    doomed = users.filter((u) => inTests.has(u.id) && !kept.has(u.id) && !creators.has(u.id) && !owners.has((u.email ?? "").toLowerCase()));
  }
  const files = (await Promise.all(ids.flatMap((id) => [listFiles(db, "files", id), listFiles(db, "logos", id)]))).flat();
  const counts: Record<string, number> = {};
  for (const t of VENTURE_TABLES) {
    const q = db.from(t).select("*", { count: "exact", head: true });
    const { count } = ids.length ? await (t === "ventures" ? q.in("id", ids) : q.in("venture_id", ids)) : { count: 0 };
    counts[t] = count ?? 0;
  }
  return { ventures, users: doomed.map((u) => ({ id: u.id, email: u.email ?? "" })), files, counts };
}

/** Full JSON export of the rows that would be deleted. */
export async function backupData(db: SupabaseClient, plan: ResetPlan) {
  const ids = plan.ventures.map((v) => v.id);
  const tables: Record<string, unknown[]> = {};
  for (const t of VENTURE_TABLES) {
    if (!ids.length) { tables[t] = []; continue; }
    const rows: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const q = db.from(t).select("*").range(from, from + 999);
      const { data } = await (t === "ventures" ? q.in("id", ids) : q.in("venture_id", ids));
      rows.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    tables[t] = rows;
  }
  const { data: profiles } = plan.users.length ? await db.from("profiles").select("*").in("id", plan.users.map((u) => u.id)) : { data: [] };
  return { exported_at: new Date().toISOString(), tables, profiles, users: plan.users, files: plan.files };
}

export async function executeReset(db: SupabaseClient, plan: ResetPlan, actor: { id?: string | null; mode: string }) {
  const byBucket: Record<string, string[]> = {};
  for (const f of plan.files) {
    const [bucket, path] = [f.slice(0, f.indexOf(":")), f.slice(f.indexOf(":") + 1)];
    (byBucket[bucket] ??= []).push(path);
  }
  for (const [bucket, paths] of Object.entries(byBucket)) {
    for (let i = 0; i < paths.length; i += 100) await db.storage.from(bucket).remove(paths.slice(i, i + 100));
  }
  const ids = plan.ventures.map((v) => v.id);
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await db.from("ventures").delete().in("id", ids.slice(i, i + 100)); // cascades to all venture data
    if (error) throw new Error(error.message);
  }
  for (const u of plan.users) await db.auth.admin.deleteUser(u.id);
  await db.from("audit_log").insert({
    actor_id: actor.id ?? null, action: actor.mode === "all" ? "reset.all" : "reset.tests",
    detail: { ventures: plan.ventures.length, users: plan.users.length, files: plan.files.length },
  });
}
