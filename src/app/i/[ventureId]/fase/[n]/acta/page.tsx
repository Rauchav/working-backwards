import { getVentureContext } from "@/lib/venture";
import { loadMinutes } from "@/lib/minutes";
import { buttonVariants } from "@/components/ui/button";
import { PrintButton } from "./print-button";

export default async function MinutesPage({ params }: { params: Promise<{ ventureId: string; n: string }> }) {
  const { ventureId, n } = await params;
  const { supabase } = await getVentureContext(ventureId);
  const m = await loadMinutes(supabase, ventureId, Number(n));
  if (!m) return <p className="rounded-xl border bg-card p-4">El acta estará disponible cuando se publique la matriz.</p>;
  const api = `/api/export/${ventureId}/${n}`;
  return (
    <article className="space-y-5 print:text-black">
      <div className="flex flex-wrap gap-2 print:hidden">
        <PrintButton />
        <a className={buttonVariants({ variant: "outline" })} href={`${api}?format=doc`}>Descargar Word</a>
        <a className={buttonVariants({ variant: "outline" })} href={`${api}?format=csv`}>Descargar matriz (CSV)</a>
      </div>
      <header>
        <p className="text-sm font-bold text-blue">Acta · {m.idea}</p>
        <h1 className="text-2xl font-black text-navy">{m.phaseTitle}{m.round > 1 ? ` · ronda ${m.round}` : ""}</h1>
        <p className="text-sm">Participantes: {m.people.join(", ")}</p>
      </header>
      {m.decision?.decision && (
        <section className="rounded-xl border border-foreground/20 p-4">
          <h2 className="text-xl font-black">Decisión: {m.decision.decision}</h2>
          <p className="whitespace-pre-wrap">Plan de 7 días: {m.decision.plan?.text}</p>
        </section>
      )}
      {m.questions.length > 0 && (
      <section>
        <h2 className="text-lg font-black text-navy">Preguntas y acuerdos</h2>
        <table className="mt-2 w-full border-collapse text-left text-sm">
          <thead><tr className="border-b"><th className="p-1">Pregunta</th><th className="p-1">Estado</th><th className="p-1">Acuerdo</th></tr></thead>
          <tbody>{m.questions.map((q) => <tr key={q.prompt} className="border-b align-top"><td className="p-1">{q.prompt}</td><td className="p-1">{q.state}{q.kind && ` (${q.kind})`}</td><td className="p-1">{q.agreement || "—"}</td></tr>)}</tbody>
        </table>
      </section>
      )}
      {m.blocks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-black text-navy">Bloques</h2>
          {m.blocks.map((b) => (
            <div key={b.title} className="break-inside-avoid">
              <h3 className="font-extrabold">{b.title}</h3>
              {b.responses.map((r) => (
                <div key={r.name} className="mt-1 text-sm">
                  <p className="font-bold">{r.name}</p>
                  <ul className="list-disc pl-5">{r.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}
      <section>
        <h2 className="text-lg font-black text-navy">Puerta</h2>
        <ul className="list-disc pl-5 text-sm">{m.gate.map((g) => <li key={g.text}>{g.text}: {g.votes.join("; ") || "sin votos"}</li>)}</ul>
        {m.phase.forced_close && <p className="text-sm font-bold">Cierre forzado: {m.phase.close_reason}</p>}
      </section>
      {m.doubts && (
        <section className="break-inside-avoid">
          <h2 className="text-lg font-black text-navy">Dudas de la Preparación</h2>
          {m.doubts.answered.length === 0 ? <p className="text-sm">Ninguna respondida en esta fase.</p> : (
            <ul className="mt-1 space-y-2 text-sm">
              {m.doubts.answered.map((d) => (
                <li key={d.text} className="rounded-lg border p-2">
                  <p className="font-semibold">{d.text} <span className="font-normal text-muted-foreground">— planteada por {d.by}</span></p>
                  <p><strong>Respuesta:</strong> {d.answer}</p>
                  <p className="text-xs text-muted-foreground">Fuente: {d.source}</p>
                </li>
              ))}
            </ul>
          )}
          {m.doubts.open.length > 0 && <p className="mt-2 text-sm"><strong>Siguen abiertas ({m.doubts.open.length}):</strong> {m.doubts.open.map((d) => `${d.text} (${d.by})`).join(" · ")}</p>}
        </section>
      )}
      <section>
        <h2 className="text-lg font-black text-navy">Tareas</h2>
        <ul className="list-disc pl-5 text-sm">{m.tasks.map((t) => <li key={t.title}>{t.title} — {t.who || "sin responsable"} — {t.due || "sin fecha"} — {t.status}{t.methods && ` — medio: ${t.methods}`}</li>)}</ul>
      </section>
    </article>
  );
}
