"use server";
// Owner portal actions. Content edits run as the owner (RLS: owner + draft version only).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { friendly, type ActionResult } from "@/lib/action-result";
import { isOwnerEmail } from "@/lib/owner";
import { parsePack } from "@/method/pack";
import { BriefSchema, missingRequired, type Brief } from "@/method/brief";
import { createVentureFromPack, exportPack } from "@/lib/content";

const EDITABLE: Record<string, string[]> = {
  content_questions: ["section", "code", "prompt", "why", "good_example", "bad_example", "position"],
  content_gate_items: ["text", "position"],
  content_blocks: ["title", "instructions", "config"],
  content_glossary: ["term", "definition"],
  content_phases: ["title", "objective", "sections"],
};

function pick(table: string, patch: Record<string, unknown>) {
  const allowed = EDITABLE[table];
  if (!allowed) throw new Error("invalid table");
  return Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
}

export async function updateContentRow(ventureId: string, table: string, id: string, patch: Record<string, unknown>): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.from(table).update(pick(table, patch)).eq("id", id).eq("venture_id", ventureId).select("id");
  if (!error && !data?.length) return { ok: false, error: "Esta versión ya está publicada: crea una versión nueva para editar." };
  revalidatePath(`/ideas/${ventureId}/vista-previa`);
  return friendly(error);
}

export async function insertContentRow(ventureId: string, versionId: string, table: string, row: Record<string, unknown>): Promise<ActionResult> {
  const supabase = await createClient();
  const extra = Object.fromEntries(Object.entries(row).filter(([k]) => ["phase_number", "block_type"].includes(k)));
  const { error } = await supabase.from(table).insert({ ...pick(table, row), ...extra, venture_id: ventureId, version_id: versionId });
  revalidatePath(`/ideas/${ventureId}/vista-previa`);
  return friendly(error);
}

export async function deleteContentRow(ventureId: string, table: string, id: string): Promise<ActionResult> {
  pick(table, {});
  const supabase = await createClient();
  const { error } = await supabase.from(table).delete().eq("id", id).eq("venture_id", ventureId);
  revalidatePath(`/ideas/${ventureId}/vista-previa`);
  return friendly(error);
}

export async function publishVersion(ventureId: string, versionId: string, reason?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_content_version", { ver: versionId, p_reason: reason ?? null });
  revalidatePath("/", "layout");
  return friendly(error);
}

export async function newVersion(ventureId: string, reason?: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("new_content_version", { v: ventureId, p_reason: reason ?? "" });
  revalidatePath(`/ideas/${ventureId}/vista-previa`);
  return friendly(error);
}

export async function saveTheme(ventureId: string, theme: { primary?: string; accent?: string; font?: string; logoUrl?: string }): Promise<ActionResult> {
  const hex = /^#[0-9a-fA-F]{6}$/;
  const clean = {
    ...(theme.primary && hex.test(theme.primary) ? { primary: theme.primary } : {}),
    ...(theme.accent && hex.test(theme.accent) ? { accent: theme.accent } : {}),
    ...(theme.font?.trim() ? { font: theme.font.trim().slice(0, 60) } : {}),
    ...(theme.logoUrl?.startsWith("https://") ? { logoUrl: theme.logoUrl } : {}),
  };
  const supabase = await createClient();
  const { error } = await supabase.from("ventures").update({ theme: clean }).eq("id", ventureId);
  revalidatePath("/", "layout");
  return friendly(error);
}

async function requireOwner() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !isOwnerEmail(user.email)) throw new Error("forbidden");
  return user;
}

export async function uploadPack(form: FormData): Promise<ActionResult> {
  let user;
  try { user = await requireOwner(); } catch { return { ok: false, error: "Solo el propietario puede cargar paquetes." }; }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Elige un archivo .pack.json." };
  if (file.size > 2_000_000) return { ok: false, error: "El archivo es demasiado grande (máx. 2 MB)." };
  let json: unknown;
  try { json = JSON.parse(await file.text()); } catch { return { ok: false, error: "El archivo no es un JSON válido." }; }
  const r = parsePack(json);
  if (!r.ok) return { ok: false, error: "Paquete no válido: " + r.errors.slice(0, 5).join(" · ") };
  const { ventureId } = await createVentureFromPack(createAdminClient(), user.id, r.pack, { isTest: form.get("is_test") === "on" });
  redirect(`/ideas/${ventureId}/vista-previa`);
}

export async function downloadPack(ventureId: string): Promise<ActionResult> {
  const supabase = await createClient();
  try {
    return { ok: true, data: JSON.stringify(await exportPack(supabase, ventureId), null, 2) };
  } catch {
    return { ok: false, error: "No se pudo exportar." };
  }
}

/** Creates the draft idea from the 6-block wizard. The builder agent fills its content next. */
export async function createIdea(brief: Brief, isTest: boolean): Promise<ActionResult> {
  let user;
  try { user = await requireOwner(); } catch { return { ok: false, error: "Solo el propietario puede crear ideas." }; }
  const b = BriefSchema.safeParse(brief);
  if (!b.success) return { ok: false, error: "Hay respuestas demasiado largas." };
  const missing = missingRequired(b.data);
  if (missing.length) return { ok: false, error: `Faltan campos obligatorios (puedes escribir “no sé”): ${missing.join(", ")}` };
  const hex = /^#[0-9a-fA-F]{6}$/;
  const theme = {
    ...(hex.test(b.data.theme_primary ?? "") ? { primary: b.data.theme_primary } : {}),
    ...(hex.test(b.data.theme_accent ?? "") ? { accent: b.data.theme_accent } : {}),
    ...(b.data.theme_font?.trim() ? { font: b.data.theme_font.trim().slice(0, 60) } : {}),
  };
  const db = createAdminClient();
  const { data, error } = await db.from("ventures").insert({
    name: b.data.name.trim(), brief: b.data, theme, is_test: isTest, ai_mock: isTest, created_by: user.id,
    video_link: /^https?:\/\//.test(b.data.video_link ?? "") ? b.data.video_link : null,
  }).select("id").single();
  if (error) return friendly(error);
  await db.from("audit_log").insert({ venture_id: data.id, actor_id: user.id, action: "venture.create", detail: { is_test: isTest } });
  return { ok: true, data: data.id };
}
