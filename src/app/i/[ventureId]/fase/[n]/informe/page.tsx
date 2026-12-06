import { redirect } from "next/navigation";
import { getVentureContext } from "@/lib/venture";
import type { DoubtSummary, FinalReport } from "@/lib/final-report-data";
import { PrintButton } from "../acta/print-button";

type Doc = FinalReport & { sources?: { id: string; label: string }[]; press_confirmed?: boolean; doubts?: DoubtSummary[] };
const VERDICT = { confirmado: "[confirmado con fuente]", solo_hipotesis: "[solo hipótesis]", sin_dato: "[sin dato]" } as const;
const REAL = { si: "realista", dudoso: "dudoso", no: "poco realista" } as const;

/** Claude's final report (phase 5): a recommendation. Printable / exportable to PDF like the minutes. */
export default async function FinalReportPage({ params }: { params: Promise<{ ventureId: string; n: string }> }) {
  const { ventureId } = await params;
  const { supabase, venture, role } = await getVentureContext(ventureId);
  if (!role) redirect(`/i/${ventureId}`);
  const { data } = await supabase.from("consolidated_docs").select("data").eq("venture_id", ventureId).eq("phase_number", 5).eq("kind", "final_report").order("round", { ascending: false }).limit(1).maybeSingle();
  const r = data?.data as Doc | undefined;
  if (!r) return <p className="rounded-xl border bg-card p-4">El informe final aún no se generó (panel de la Fase 5, con la matriz publicada).</p>;
  const label = (id: string) => r.sources?.find((s) => s.id === id)?.label ?? id;
  const Src = ({ ids }: { ids: string[] }) => ids.length ? <span className="block text-xs text-muted-foreground">Fuente: {ids.map(label).join(" · ")}</span> : null;
  const List = ({ title, items }: { title: string; items: { text: string; sources: string[] }[] }) => items.length ? (
    <section className="break-inside-avoid">
      <h2 className="text-lg font-black text-navy">{title}</h2>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((x, i) => <li key={i}>{x.text}<Src ids={x.sources} /></li>)}</ul>
    </section>
  ) : null;
  return (
    <article className="space-y-5 print:text-black">
      <div className="flex flex-wrap gap-2 print:hidden"><PrintButton /></div>
      <header>
        <p className="text-sm font-bold text-blue">Informe final · {venture.name}</p>
        <h1 className="text-2xl font-black text-navy">Recomendación de Claude: {r.recommendation.decision}</h1>
        <p className="text-sm">{r.recommendation.summary}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Es una recomendación: el equipo decide y la registra. Generado el {new Date(r.generated_at).toLocaleDateString("es")}{r.mock ? " (modo simulado)" : ""}.
          {r.press_confirmed === false && " El comunicado v1 usado aún no estaba confirmado por el Consolidador."}
        </p>
        {venture.decision && <p className="mt-1 font-bold">Decisión registrada por el equipo: {venture.decision}</p>}
      </header>
      <section>
        <h2 className="text-lg font-black text-navy">1. Verificación del comunicado v1</h2>
        {!r.claims.length ? <p className="text-sm">Sin afirmaciones verificables (o sin comunicado v1).</p> : (
          <ul className="mt-1 space-y-2 text-sm">
            {r.claims.map((c, i) => (
              <li key={i} className="break-inside-avoid rounded-lg border p-2">
                <p>“{c.quote}” <strong>{VERDICT[c.verdict]}</strong> · {REAL[c.realistic]}</p>
                <p className="text-muted-foreground">{c.comment}</p>
                <Src ids={c.sources} />
              </li>
            ))}
          </ul>
        )}
      </section>
      <List title="2. Riesgos abiertos" items={r.risks} />
      <List title="Supuestos sin validar" items={r.assumptions} />
      <section className="space-y-2">
        <h2 className="text-lg font-black text-navy">3. Deliberación</h2>
        <List title="Por qué sí" items={r.deliberation.pros} />
        <List title="Por qué no" items={r.deliberation.cons} />
        {r.deliberation.weighs_most.text && <p className="text-sm"><strong>Qué pesa más:</strong> {r.deliberation.weighs_most.text}<Src ids={r.deliberation.weighs_most.sources} /></p>}
      </section>
      {!!r.doubts?.length && (
        <section className="break-inside-avoid">
          <h2 className="text-lg font-black text-navy">Dudas de la Preparación ({r.doubts.filter((d) => d.answer).length} de {r.doubts.length} respondidas)</h2>
          <ul className="mt-1 space-y-1 text-sm">
            {r.doubts.map((d, i) => (
              <li key={i}><strong>{d.text}</strong> <span className="text-muted-foreground">— {d.raised_by.join(", ")}</span><br />
                {d.answer ? <>Respuesta (Fase {d.phase}): {d.answer}</> : <span className="text-orange">Sin respuesta: riesgo abierto.</span>}</li>
            ))}
          </ul>
        </section>
      )}
      {r.recommendation.decision === "AJUSTAR" && (
        <section className="space-y-2">
          <h2 className="text-lg font-black text-navy">4. Si es AJUSTAR</h2>
          <List title="Qué cambiar" items={r.adjust.change} />
          <List title="Qué validar antes de volver a decidir" items={r.adjust.validate} />
        </section>
      )}
    </article>
  );
}
