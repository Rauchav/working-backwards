// Fills example answers/blocks for participants of a TEST idea (service-role client). Used by the wizard,
// the Consolidator's test tools and `npm run seed:demo`.
import type { SupabaseClient } from "@supabase/supabase-js";
import { sampleAnswer, sampleBlock } from "@/method/sample-answers";
import type { BlockType } from "@/method/blueprint";

export async function fillSample(db: SupabaseClient, ventureId: string, phase: number, userIds: string[], opts: { submit: boolean }) {
  const { data: v } = await db.from("ventures").select("is_test, content_version_id").eq("id", ventureId).single();
  if (!v?.is_test) throw new Error("only test ideas");
  const { data: ph } = await db.from("venture_phases").select("round, round_question_ids, status").eq("venture_id", ventureId).eq("phase_number", phase).single();
  if (ph?.status !== "open") return;
  const [{ data: qs }, { data: blocks }, { data: members }] = await Promise.all([
    db.from("content_questions").select("id, prompt").eq("version_id", v.content_version_id).eq("phase_number", phase).order("position"),
    ph.round === 1 ? db.from("content_blocks").select("id, block_type, config").eq("version_id", v.content_version_id).eq("phase_number", phase) : Promise.resolve({ data: [] }),
    db.from("venture_members").select("user_id").eq("venture_id", ventureId).eq("status", "active").order("created_at"),
  ]);
  const order = (members ?? []).map((m) => m.user_id);
  const now = new Date().toISOString();
  for (const uid of userIds) {
    const person = Math.max(order.indexOf(uid), 0);
    const { data: done } = await db.from("answers").select("id").eq("venture_id", ventureId).eq("phase_number", phase)
      .eq("round", ph.round).eq("user_id", uid).not("submitted_at", "is", null).limit(1);
    if (done?.length) continue;
    const list = (qs ?? []).filter((q) => !ph.round_question_ids || ph.round_question_ids.includes(q.id));
    await db.from("answers").upsert(
      list.map((q, i) => ({ venture_id: ventureId, phase_number: phase, round: ph.round, question_id: q.id, user_id: uid, ...sampleAnswer(q.prompt, i, person), submitted_at: opts.submit ? now : null })),
      { onConflict: "question_id,user_id,round" },
    );
    if (blocks?.length) {
      await db.from("block_responses").upsert(
        blocks.map((b) => ({ venture_id: ventureId, phase_number: phase, round: ph.round, block_id: b.id, user_id: uid, data: sampleBlock(b.block_type as BlockType, b.config, person), submitted_at: opts.submit ? now : null })),
        { onConflict: "block_id,user_id,round" },
      );
    }
  }
}
