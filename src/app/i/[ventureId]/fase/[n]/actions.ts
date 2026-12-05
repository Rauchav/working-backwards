"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { friendly, type ActionResult } from "@/lib/action-result";
import { validateAnswer, validateBlock, type BlockData } from "@/lib/validation";
import { METHOD_KEYS, type BlockType, type Tag } from "@/method/blueprint";

const AnswerSchema = z.object({
  body: z.string().max(10000),
  tag: z.enum(["C", "H", "D", "P"]).nullable(),
  evidence: z.string().max(4000),
  pending_data: z.string().max(4000),
  methods: z.array(z.enum(METHOD_KEYS)).max(METHOD_KEYS.length).default([]),
});

export async function saveAnswer(ventureId: string, phase: number, round: number, questionId: string, input: unknown): Promise<ActionResult> {
  const a = AnswerSchema.safeParse(input);
  if (!a.success) return { ok: false, error: "Respuesta demasiado larga." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión vencida: vuelve a entrar." };
  const { error } = await supabase.from("answers").upsert(
    { venture_id: ventureId, phase_number: phase, round, question_id: questionId, user_id: user.id, ...a.data },
    { onConflict: "question_id,user_id,round" },
  );
  return friendly(error);
}

export async function saveBlock(ventureId: string, phase: number, round: number, blockId: string, data: BlockData): Promise<ActionResult> {
  if (JSON.stringify(data).length > 60000) return { ok: false, error: "El bloque es demasiado largo." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión vencida: vuelve a entrar." };
  const { error } = await supabase.from("block_responses").upsert(
    { venture_id: ventureId, phase_number: phase, round, block_id: blockId, user_id: user.id, data, updated_at: new Date().toISOString() },
    { onConflict: "block_id,user_id,round" },
  );
  return friendly(error);
}

/** Server-side re-validation, then the atomic submit function. */
export async function submitPhase(ventureId: string, phase: number): Promise<ActionResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sesión vencida." };
  const { data: ph } = await supabase.from("venture_phases").select("round").eq("venture_id", ventureId).eq("phase_number", phase).single();
  const [{ data: answers }, { data: blocks }, { data: responses }] = await Promise.all([
    supabase.from("answers").select("body, tag, evidence, pending_data, methods").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", ph!.round).eq("user_id", user.id),
    ph!.round === 1
      ? supabase.from("content_blocks").select("id, block_type, version_id, config").eq("venture_id", ventureId).eq("phase_number", phase)
      : Promise.resolve({ data: [] as { id: string; block_type: string; version_id: string; config: Record<string, unknown> }[] }),
    supabase.from("block_responses").select("block_id, data").eq("venture_id", ventureId).eq("phase_number", phase).eq("round", ph!.round).eq("user_id", user.id),
  ]);
  const { data: v } = await supabase.from("ventures").select("content_version_id").eq("id", ventureId).single();
  const errors = (answers ?? []).flatMap((a) => validateAnswer({ ...a, tag: a.tag as Tag | null }).errors);
  for (const b of (blocks ?? []).filter((b) => b.version_id === v?.content_version_id)) {
    const r = responses?.find((x) => x.block_id === b.id);
    errors.push(...validateBlock(b.block_type as BlockType, r?.data as BlockData, b.config).errors);
  }
  if (errors.length) return { ok: false, error: `Corrige ${errors.length} alerta(s) antes de enviar.` };
  const { error } = await supabase.rpc("submit_phase", { v: ventureId, p: phase });
  revalidatePath(`/i/${ventureId}`, "layout");
  return friendly(error);
}
