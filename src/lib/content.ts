// Persist / load an idea's content. Takes any Supabase client (service role in CLI/server, owner session in UI).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pack, PackContent } from "@/method/pack";

function check<T>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (r.error || r.data == null) throw new Error(`${what}: ${r.error?.message ?? "sin datos"}`);
  return r.data;
}

function ok(r: { error: { message: string } | null }, what: string) {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
}

export async function insertContent(db: SupabaseClient, ventureId: string, versionId: string, c: PackContent) {
  const base = { venture_id: ventureId, version_id: versionId };
  ok(await db.from("content_phases").insert(c.phases.map((p) => ({ ...base, ...p }))), "content_phases");
  ok(await db.from("content_questions").insert(c.questions.map((q, i) => ({ ...base, ...q, position: i }))), "content_questions");
  if (c.gate_items.length)
    ok(await db.from("content_gate_items").insert(c.gate_items.map((g, i) => ({ ...base, ...g, position: i }))), "content_gate_items");
  if (c.blocks.length)
    ok(await db.from("content_blocks").insert(c.blocks.map((b, i) => ({ ...base, ...b, position: i }))), "content_blocks");
  if (c.glossary.length) ok(await db.from("content_glossary").insert(c.glossary.map((g) => ({ ...base, ...g }))), "content_glossary");
}

export async function loadContent(db: SupabaseClient, versionId: string): Promise<PackContent> {
  const q = (t: string, order: string) => db.from(t).select("*").eq("version_id", versionId).order("phase_number").order(order);
  const [phases, questions, gates, blocks, glossary] = await Promise.all([
    db.from("content_phases").select("*").eq("version_id", versionId).order("phase_number"),
    q("content_questions", "position"),
    q("content_gate_items", "position"),
    q("content_blocks", "position"),
    db.from("content_glossary").select("*").eq("version_id", versionId).order("term"),
  ]);
  return {
    phases: check(phases, "phases").map(({ phase_number, title, objective, sections }) => ({ phase_number, title, objective, sections })),
    questions: check(questions, "questions").map(({ phase_number, section, code, prompt, why, good_example, bad_example }) => ({
      phase_number, section, code: code ?? undefined, prompt, why, good_example, bad_example,
    })),
    gate_items: check(gates, "gates").map(({ phase_number, text }) => ({ phase_number, text })),
    blocks: check(blocks, "blocks").map(({ phase_number, block_type, title, instructions, config }) => ({
      phase_number, block_type, title, instructions, config,
    })),
    glossary: check(glossary, "glossary").map(({ term, definition }) => ({ term, definition })),
  };
}

/** Creates a draft idea (version 1, draft) from a pack. Needs a service-role client. */
export async function createVentureFromPack(admin: SupabaseClient, ownerId: string, pack: Pack, opts: { isTest?: boolean } = {}) {
  const venture = check(
    await admin.from("ventures").insert({
      name: pack.venture.name,
      brief: pack.venture.brief,
      theme: pack.venture.theme,
      is_test: opts.isTest ?? false,
      ai_mock: opts.isTest ?? false,
      created_by: ownerId,
    }).select("id").single(),
    "ventures",
  );
  const version = check(
    await admin.from("venture_content_versions").insert({ venture_id: venture.id, version: 1, created_by: ownerId }).select("id").single(),
    "versions",
  );
  await insertContent(admin, venture.id, version.id, pack.content);
  return { ventureId: venture.id as string, versionId: version.id as string };
}

export async function exportPack(db: SupabaseClient, ventureId: string): Promise<Pack> {
  const v = check(await db.from("ventures").select("name, brief, theme, content_version_id").eq("id", ventureId).single(), "venture");
  let versionId = v.content_version_id as string | null;
  if (!versionId) {
    const draft = check(
      await db.from("venture_content_versions").select("id").eq("venture_id", ventureId).order("version", { ascending: false }).limit(1).single(),
      "version",
    );
    versionId = draft.id;
  }
  return {
    format: "working-backwards.pack",
    schema_version: 1,
    venture: { name: v.name, brief: v.brief ?? {}, theme: v.theme ?? {} },
    content: await loadContent(db, versionId!),
  };
}
