import { getVentureContext } from "@/lib/venture";
import { GOLDEN_RULES, PHASES, ROLES, TAGS, type Role, type Tag } from "@/method/blueprint";
import { TagChip } from "@/components/tag-chip";

const STAGES: Record<Role, string[]> = {
  consolidator: [
    "Define el calendario (entrega ≥48 h antes de cada reunión), el enlace de videollamada y aprueba los ingresos.",
    "Cuando todos envían o vence la fecha: Consolidar con Claude (o sin IA) y espera el aviso de propuesta lista.",
    "Revisa en orden: alertas, etiquetas, estado de cada pregunta, contradicciones, tareas y agenda. Corrige lo que no te convenza.",
    "Si alguien no entregó: Recordar, o consolida sin su entrega (queda constancia).",
    "Publica la matriz 24 a 48 h antes de la reunión.",
    "En la reunión registra acuerdos y crea tareas con responsable y fecha en cada “Nadie sabe”.",
    "Si todos marcaron todas las casillas de la puerta: Cerrar fase. Si no: nueva ronda corta solo con lo pendiente. Exporta el acta.",
  ],
  facilitator: [
    "Responde la fase como todos.",
    "Con la matriz publicada, revisa la agenda de 90 min y confirma el enlace.",
    "Abre el modo reunión: temporizador por segmento; en cada diferencia pregunta ¿dato que se averigua o decisión que tomamos?",
    "Al cierre, confirma que todas las tareas tengan responsable y fecha.",
  ],
  partner: [
    "Lee los acuerdos de la fase anterior y responde solo, una pregunta por vez.",
    "Revisa el resumen, corrige las alertas y envía antes de la fecha límite.",
    "Lee la matriz (15 min en silencio) y marca con ⭐ 2 o 3 puntos.",
    "En la reunión, vota la puerta. Después ejecuta tus tareas y sube la evidencia.",
  ],
};

export default async function HelpPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { supabase, venture, role } = await getVentureContext(ventureId);
  const { data: glossary } = venture.content_version_id
    ? await supabase.from("content_glossary").select("term, definition").eq("version_id", venture.content_version_id).order("term")
    : { data: [] };
  const roles = role ? [role, ...(Object.keys(ROLES) as Role[]).filter((r) => r !== role)] : (Object.keys(ROLES) as Role[]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-black text-navy">Ayuda · {venture.name}</h1>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-black text-navy">Reglas de oro</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{GOLDEN_RULES.map((r) => <li key={r}>{r}</li>)}</ol>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-black text-navy">Cómo etiquetar</h2>
        <ul className="mt-2 space-y-3 text-sm">
          {(Object.keys(TAGS) as Tag[]).map((t) => (
            <li key={t}><TagChip tag={t} long /> {TAGS[t].help}<br /><strong className="text-green">✔ Bien:</strong> {TAGS[t].good}<br /><strong className="text-red">✖ Mal:</strong> {TAGS[t].bad}</li>
          ))}
        </ul>
      </section>
      {roles.map((r) => (
        <details key={r} open={r === role} className="rounded-xl border bg-card p-4">
          <summary className="cursor-pointer text-lg font-black text-navy">Manual del {ROLES[r].label}{r === role ? " (tu rol)" : ""}</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{STAGES[r].map((s) => <li key={s}>{s}</li>)}</ol>
          <p className="mt-2 text-sm"><strong>No hace:</strong> {ROLES[r].doesNot.join(" ")}</p>
        </details>
      ))}
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-black text-navy">Qué se trabaja en cada fase</h2>
        <ul className="mt-2 space-y-1 text-sm">{PHASES.map((p) => <li key={p.number}><strong>{p.title}:</strong> {p.objective}</li>)}</ul>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="text-lg font-black text-navy">Glosario</h2>
        <dl className="mt-2 space-y-1 text-sm">{(glossary ?? []).map((g) => <div key={g.term}><dt className="inline font-bold">{g.term}:</dt> <dd className="inline">{g.definition}</dd></div>)}</dl>
      </section>
      <p className="text-sm">Claude no decide GO/NO-GO, no puntúa y no inventa datos: todo lo que propone lo revisan y confirman las personas.</p>
    </div>
  );
}
