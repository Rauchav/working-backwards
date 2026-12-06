import "server-only";
// Email notifications. Every message is recorded in `notifications`; it is only sent through Resend when
// EMAIL_DRY_RUN is not "true" and the idea is not a test idea (then status = "simulated").
import { createAdminClient } from "@/lib/supabase/server";
import { PHASES } from "@/method/blueprint";

type Vars = Record<string, unknown>;
type Tpl = (idea: string, link: string, v: Vars) => { subject: string; lines: string[]; cta?: string };

const phaseName = (n: unknown) => (Number(n) === 0 ? "la Preparación" : `la ${PHASES[Number(n)]?.title ?? `Fase ${n}`}`);

const TEMPLATES: Record<string, Tpl> = {
  invitation: (idea) => ({
    subject: `Te invitan a validar ${idea}`,
    lines: [`Te invitaron a participar en la validación de ${idea} con el método Working Backwards.`, "Entra con este enlace, escribe tu correo (recibirás un código) y completa tu bienvenida."],
    cta: "Unirme",
  }),
  join_request: (idea, _l, v) => ({ subject: `${idea}: nuevo pedido de ingreso`, lines: [`${v.name ?? "Alguien"} pidió ingresar. Apruébalo en Equipo y calendario.`], cta: "Revisar pedidos" }),
  member_approved: (idea) => ({ subject: `Ya eres parte de ${idea}`, lines: ["El Consolidador aprobó tu ingreso.", "Si aún no terminaste tu bienvenida, complétala: sin compromiso no se abre tu primera fase."], cta: "Entrar" }),
  calendar_change: (idea, _l, v) => ({ subject: `${idea}: piden un cambio de calendario`, lines: [`Comentario: “${v.comment}”`], cta: "Ver calendario" }),
  calendar_updated: (idea) => ({ subject: `${idea}: el calendario cambió`, lines: ["El Consolidador actualizó las fechas. Revísalas en el mapa del viaje."], cta: "Ver fechas" }),
  phase_opened: (idea, _l, v) => ({
    subject: `${idea}: se abrió ${phaseName(v.phase)}`,
    lines: [`Ya puedes responder ${phaseName(v.phase)}. Responde solo, sin comentar tus respuestas con nadie hasta la reunión.`, v.due ? `Fecha límite: ${v.due}.` : ""],
    cta: "Responder ahora",
  }),
  reminder: (idea, _l, v) => ({
    subject: `${idea}: faltan ${v.hours} h para entregar ${phaseName(v.phase)}`,
    lines: [`Aún no enviaste tus respuestas. La fecha límite vence en ${v.hours} horas.`, "Recuerda: “Pendiente [P]” es una respuesta válida; un casillero vacío no."],
    cta: "Terminar mis respuestas",
  }),
  matrix_published: (idea, _l, v) => ({
    subject: `${idea}: la matriz de ${phaseName(v.phase)} está publicada`,
    lines: ["Antes de la reunión:", "1. Lee la matriz (15 min en silencio).", "2. Marca con ⭐ los 2 o 3 puntos que quieres discutir.", "3. Revisa la lista de la puerta.", v.meeting ? `Reunión: ${v.meeting}. ${v.video ? `Enlace: ${v.video}` : ""}` : ""],
    cta: "Ver la matriz",
  }),
  consolidation_ready: (idea, _l, v) => ({ subject: `${idea}: propuesta de consolidación lista`, lines: [`Claude terminó la propuesta de ${phaseName(v.phase)}. Revísala con la lista de casillas antes de publicar.`], cta: "Revisar" }),
  task_due: (idea, _l, v) => ({
    subject: `${idea}: ${v.late ? "tarea vencida" : "tarea que vence pronto"}`,
    lines: [`“${v.title}” ${v.late ? "venció" : "vence"} el ${v.due}${v.who ? ` (responsable: ${v.who})` : ""}.`, "Márcala como hecha con el resultado y un enlace o archivo como evidencia."],
    cta: "Ver tareas",
  }),
  doubt_answered: (idea, _l, v) => ({
    subject: `${idea}: respondimos una de tus dudas`,
    lines: [`En la Preparación preguntaste: “${v.doubt}”`, `Respuesta (con lo acordado en ${phaseName(v.phase)}): ${v.answer}`, v.sources ? `Fuente: ${v.sources}.` : ""],
    cta: "Ver el acta",
  }),
  validation_round: (idea, _l, v) => ({
    subject: `${idea}: ronda de validación de ${phaseName(v.phase)}`,
    lines: [`Se abrió una ronda corta con ${v.n} pregunta(s) pendiente(s). Junto a cada una verás el resultado de sus tareas.`, `Responde antes de: ${v.due}.`, `Reunión de validación: ${v.meeting}.`],
    cta: "Responder la ronda",
  }),
  meeting_summary: (idea, _l, v) => ({ subject: `${idea}: resumen de la reunión de ${phaseName(v.phase)}`, lines: (v.lines as string[]) ?? [], cta: "Ver acta" }),
  phase_closed: (idea, _l, v) => ({ subject: `${idea}: se cerró ${phaseName(v.phase)}`, lines: [v.next !== undefined ? `Se abrió ${phaseName(v.next)}.` : "Validación terminada."], cta: "Ver el mapa" }),
};

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function renderEmail(idea: string, link: string, t: ReturnType<Tpl>) {
  const lines = t.lines.filter(Boolean);
  const html = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;color:#18181b">
<p style="font-size:16px;font-weight:600;letter-spacing:-0.01em;margin:0 0 16px">Working Backwards</p>
<p style="font-size:13px;color:#52525b;margin:0 0 8px">${esc(idea)}</p>
${lines.map((l) => `<p style="font-size:15px;line-height:1.5">${esc(l)}</p>`).join("")}
${t.cta ? `<p><a href="${esc(link)}" style="display:inline-block;background:#18181b;color:#fafafa;font-weight:600;padding:12px 20px;border-radius:10px;text-decoration:none">${esc(t.cta)}</a></p>` : ""}
</div>`;
  return { html, text: [...lines, t.cta ? `${t.cta}: ${link}` : ""].join("\n") };
}

async function send(rows: { venture_id: string | null; user_id: string | null; to_email: string }[], kind: string, vars: Vars, linkPath: string) {
  if (!rows.length) return;
  const db = createAdminClient();
  const ventureId = rows[0].venture_id;
  const { data: v } = await db.from("ventures").select("name, is_test").eq("id", ventureId).maybeSingle();
  const idea = v?.name ?? "Working Backwards";
  const link = appUrl() + linkPath;
  const t = TEMPLATES[kind](idea, link, vars);
  const { html, text } = renderEmail(idea, link, t);
  const dry = process.env.EMAIL_DRY_RUN === "true" || !!v?.is_test || !process.env.RESEND_API_KEY;

  for (const r of rows) {
    let status: "sent" | "simulated" | "failed" = "simulated", error: string | null = null;
    if (!dry) {
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from: process.env.EMAIL_FROM || "Working Backwards <onboarding@resend.dev>", to: r.to_email, subject: t.subject, html, text }),
        });
        status = res.ok ? "sent" : "failed";
        if (!res.ok) error = `resend ${res.status}`;
      } catch {
        status = "failed";
        error = "network";
      }
    }
    await db.from("notifications").insert({
      ...r, kind, subject: t.subject, body: text, status, error, sent_at: status === "sent" ? new Date().toISOString() : null,
    });
  }
}

async function members(ventureId: string, filter: (q: any) => any = (q) => q) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const db = createAdminClient();
  const { data } = await filter(db.from("venture_members").select("user_id, email, role, committed_at").eq("venture_id", ventureId).eq("status", "active"));
  return ((data ?? []) as { user_id: string; email: string | null }[]).filter((m) => m.email);
}

const rowsOf = (ventureId: string, ms: { user_id: string; email: string | null }[]) =>
  ms.map((m) => ({ venture_id: ventureId, user_id: m.user_id, to_email: m.email! }));

export const notify = {
  async toAll(ventureId: string, kind: string, vars: Vars, path = "") {
    await send(rowsOf(ventureId, await members(ventureId)), kind, vars, `/i/${ventureId}${path}`);
  },
  async toRole(ventureId: string, role: string, kind: string, vars: Vars, path = "") {
    await send(rowsOf(ventureId, await members(ventureId, (q) => q.eq("role", role))), kind, vars, `/i/${ventureId}${path}`);
  },
  async toUsers(ventureId: string, userIds: string[], kind: string, vars: Vars, path = "") {
    if (!userIds.length) return;
    await send(rowsOf(ventureId, await members(ventureId, (q) => q.in("user_id", userIds))), kind, vars, `/i/${ventureId}${path}`);
  },
  async toMember(memberId: string, kind: string, vars: Vars) {
    const db = createAdminClient();
    const { data: m } = await db.from("venture_members").select("venture_id, user_id, email").eq("id", memberId).single();
    if (m?.email) await send([{ venture_id: m.venture_id, user_id: m.user_id, to_email: m.email }], kind, vars, `/i/${m.venture_id}`);
  },
  async toEmails(ventureId: string, emails: string[], kind: string, vars: Vars, path: string) {
    await send(emails.map((e) => ({ venture_id: ventureId, user_id: null, to_email: e })), kind, vars, path);
  },
};
