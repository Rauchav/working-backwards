import type { BlockSummary } from "@/lib/consolidate";
import { MethodChips } from "@/components/method-chips";

/** Consolidated view of the phase's blocks (proposal by Claude or the automatic calculation). */
export function BlockSummaries({ items, source }: { items: BlockSummary[]; source: string }) {
  const shown = items.filter((b) => b.responded.length);
  if (!shown.length) return null;
  return (
    <section className="space-y-3 rounded-xl border border-blue/40 bg-card p-4" aria-labelledby="bs-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="bs-title" className="text-lg font-black text-navy">Resumen consolidado de los bloques</h2>
        <span className="text-xs font-bold">{source === "claude" ? "Propuesto por Claude" : "Propuesta automática (sin IA)"}</span>
      </div>
      {shown.map((b) => (
        <article key={b.block_id} className="space-y-2 rounded-lg border p-3 text-sm">
          <h3 className="font-extrabold text-navy">{b.title}</h3>
          <p>{b.summary}</p>
          {b.coincidences.length > 0 && <div><p className="font-bold">✔ Coincidencias</p><ul className="list-disc pl-5">{b.coincidences.map((c) => <li key={c}>{c}</li>)}</ul></div>}
          {b.differences.length > 0 && <div><p className="font-bold">≠ Diferencias</p><ul className="list-disc pl-5">{b.differences.map((c) => <li key={c}>{c}</li>)}</ul></div>}
          {b.points.length > 0 && (
            <div className="overflow-x-auto">
              <p className="font-bold">Lista única de puntos ({b.points.length})</p>
              <table className="mt-1 w-full text-left">
                <thead><tr className="border-b"><th className="p-1">Punto</th><th className="p-1">Por qué importa</th><th className="p-1">Quién lo planteó</th><th className="p-1">Fase propuesta</th><th className="p-1">Medio sugerido</th></tr></thead>
                <tbody>
                  {b.points.map((p, i) => (
                    <tr key={i} className="border-b align-top">
                      <td className="p-1">{p.text}</td><td className="p-1">{p.why || "—"}</td>
                      <td className="p-1">{p.participants.join(", ") || "—"}</td><td className="p-1 font-bold">{p.phase ? `Fase ${p.phase}` : "Por definir"}</td>
                      <td className="p-1">{p.methods?.length ? <MethodChips methods={p.methods} /> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-1 text-xs text-muted-foreground">La fase es una propuesta: el Consolidador la confirma al crear cada tarea (puede cambiar el detalle) y en la reunión.</p>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
