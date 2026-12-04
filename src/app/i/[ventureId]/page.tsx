import Link from "next/link";
import { VentureWhatNow } from "@/components/venture-what-now";
import { PHASES } from "@/method/blueprint";
import { currentPhase, fmtDate, getVentureContext, type Phase } from "@/lib/venture";
import { cn } from "@/lib/utils";

const STATUS: Record<Phase["status"], { label: string; icon: string; className: string }> = {
  locked: { label: "Con candado", icon: "🔒", className: "border-border bg-transparent text-muted-foreground opacity-70" },
  open: { label: "Respuestas abiertas", icon: "✍️", className: "border-blue/40 bg-card text-navy" },
  consolidating: { label: "Consolidando", icon: "⚙️", className: "border-orange/40 bg-card text-navy" },
  published: { label: "Matriz publicada · reunión", icon: "📋", className: "border-gold/40 bg-card text-navy" },
  closed: { label: "Cerrada", icon: "✔", className: "border-green/30 bg-card text-navy" },
};

type Progress = { user_id: string; full_name: string | null; role: string | null; answered: number; submitted: boolean };

export default async function JourneyMap({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { supabase, venture, phases, tz, role, onboarded } = await getVentureContext(ventureId);
  const cur = currentPhase(phases);

  let progress: Progress[] = [];
  let total = 0;
  if (role && cur && cur.status !== "locked") {
    const [{ data }, { count }] = await Promise.all([
      supabase.rpc("phase_progress", { v: ventureId, p: cur.phase_number }) as unknown as Promise<{ data: Progress[] | null }>,
      cur.round_question_ids
        ? Promise.resolve({ count: cur.round_question_ids.length })
        : supabase.from("content_questions").select("id", { count: "exact", head: true })
            .eq("version_id", venture.content_version_id!).eq("phase_number", cur.phase_number),
    ]);
    progress = data ?? [];
    total = count ?? 0;
  }

  return (
    <>
      <VentureWhatNow ventureId={ventureId} />

      {cur && cur.status !== "closed" && (cur.due_at || cur.meeting_at) && (
        <section className="grid gap-3 sm:grid-cols-2" aria-label="Próximas fechas">
          <div className="rounded-xl border bg-card p-4">
            <p className="text-xs font-bold uppercase text-muted-foreground">Próxima fecha límite</p>
            <p className="text-lg font-extrabold text-navy">{fmtDate(cur.due_at, tz)}</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="text-xs font-bold uppercase text-muted-foreground">Próxima reunión</p>
            <p className="text-lg font-extrabold text-navy">{fmtDate(cur.meeting_at, tz)}</p>
            {venture.video_link && role && (
              <a href={venture.video_link} className="text-sm font-bold text-blue underline" target="_blank" rel="noreferrer">Enlace de videollamada</a>
            )}
          </div>
        </section>
      )}

      <section aria-labelledby="map-title">
        <h2 id="map-title" className="mb-3 text-xl font-black text-navy">Mapa del viaje</h2>
        <ol className="relative space-y-3 border-l border-dashed border-border pl-6">
          {PHASES.map((spec) => {
            const p = phases.find((x) => x.phase_number === spec.number);
            const st = STATUS[p?.status ?? "locked"];
            const isCur = cur?.phase_number === spec.number;
            const href = p && p.status !== "locked" && role && onboarded ? `/i/${ventureId}/fase/${spec.number}` : null;
            const body = (
              <div className={cn("rounded-xl border p-4", st.className, isCur && "ring-2 ring-gold/25")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-extrabold">{spec.title}</p>
                  <span className="text-sm font-bold"><span aria-hidden>{st.icon}</span> {st.label}{p && p.round > 1 ? ` · ronda ${p.round}` : ""}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{spec.objective}</p>
                {p && (p.due_at || p.meeting_at) && (
                  <p className="mt-2 text-xs font-semibold">Entrega: {fmtDate(p.due_at, tz)} · Reunión: {fmtDate(p.meeting_at, tz)}</p>
                )}
                {p?.forced_close && <p className="mt-1 text-xs font-semibold">Cierre forzado: {p.close_reason}</p>}
              </div>
            );
            return (
              <li key={spec.number} className="relative">
                <span aria-hidden className={cn("absolute -left-[34px] top-5 size-4 rounded-full border-4 border-background", p?.status === "closed" ? "bg-green" : isCur ? "bg-gold" : "bg-border")} />
                {href ? <Link href={href} className="block hover:opacity-90">{body}</Link> : body}
              </li>
            );
          })}
          <li className="relative">
            <span aria-hidden className={cn("absolute -left-[34px] top-5 size-4 rounded-full border-4 border-background", venture.decision ? "bg-green" : "bg-border")} />
            <div className="rounded-xl border border-gold/40 bg-gold/10 p-4 text-foreground">
              <p className="font-extrabold">Decisión final</p>
              <p className="text-sm">{venture.decision ? `Decisión registrada: ${venture.decision}` : "GO / AJUSTAR / NO-GO (la toman las personas, no Claude)."}</p>
            </div>
          </li>
        </ol>
      </section>

      {progress.length > 0 && cur && (
        <section aria-labelledby="progress-title" className="rounded-xl border bg-card p-4">
          <h2 id="progress-title" className="text-lg font-black text-navy">
            Avance de {cur.phase_number === 0 ? "la Preparación" : `la Fase ${cur.phase_number}`}
          </h2>
          <p className="text-sm text-muted-foreground">Solo se muestra el avance, nunca el contenido de las respuestas.</p>
          <ul className="mt-3 space-y-2">
            {progress.map((m) => (
              <li key={m.user_id} className="flex items-center justify-between gap-3 text-sm">
                <span className="font-semibold">{m.full_name ?? "Participante"}</span>
                <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", m.submitted ? "bg-green/15 text-green ring-1 ring-inset ring-green/30" : "bg-muted text-muted-foreground")}>
                  {m.submitted ? "✔ Enviado" : `${m.answered}/${total} respondidas`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
