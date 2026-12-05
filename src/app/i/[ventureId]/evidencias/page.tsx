import { redirect } from "next/navigation";
import { getVentureContext } from "@/lib/venture";
import { METHODS, METHOD_KEYS, onlyMethods, type Method } from "@/method/blueprint";

const STATUS: Record<string, string> = { todo: "Por hacer", doing: "En curso", done: "Hecha", verified: "Verificada" };
const phaseLabel = (n: number | null) => (n === null ? "" : n === 0 ? "Preparación" : `Fase ${n}`);

type Pending = { phase: number; prompt: string; items: { who: string; text: string }[] };

/** Evidence plan: everything the team must find out, grouped by method (all surveys together, all interviews…). */
export default async function EvidencePage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { supabase, role } = await getVentureContext(ventureId);
  if (!role) redirect(`/i/${ventureId}`);
  const [{ data: tasks }, { data: answers }, { data: members }] = await Promise.all([
    supabase.from("tasks").select("id, title, detail, status, phase_number, due_date, assignee_text, methods, venture_members(full_name)").eq("venture_id", ventureId).order("phase_number").order("created_at"),
    // RLS: only answers of phases whose matrix is published are readable
    supabase.from("answers").select("question_id, user_id, phase_number, pending_data, methods, tag, content_questions(prompt, position)").eq("venture_id", ventureId)
      .in("tag", ["H", "P"]).not("submitted_at", "is", null),
    supabase.from("venture_members").select("user_id, full_name").eq("venture_id", ventureId),
  ]);
  const name = (uid: string) => members?.find((m) => m.user_id === uid)?.full_name ?? "Participante";

  const groups = [...METHOD_KEYS, null].map((m: Method | null) => {
    const ts = (tasks ?? []).filter((t) => (m ? onlyMethods(t.methods).includes(m) : !onlyMethods(t.methods).length));
    const pend = new Map<string, Pending>();
    for (const a of answers ?? []) {
      const ms = onlyMethods(a.methods);
      if (m ? !ms.includes(m) : ms.length || !a.pending_data.trim()) continue;
      const q = a.content_questions as unknown as { prompt: string } | null;
      const p: Pending = pend.get(a.question_id) ?? { phase: a.phase_number, prompt: q?.prompt ?? "", items: [] };
      const item = { who: name(a.user_id), text: a.pending_data.trim() || "(sin detalle)" };
      if (!p.items.some((x) => x.who === item.who && x.text === item.text)) p.items.push(item); // same answer in later rounds
      pend.set(a.question_id, p);
    }
    return { m, tasks: ts, pending: [...pend.values()].sort((x, y) => x.phase - y.phase) };
  }).filter((g) => g.tasks.length || g.pending.length);

  return (
    <>
      <div>
        <p className="text-sm font-semibold text-blue">Informe</p>
        <h1 className="text-2xl font-black text-navy">Plan de evidencias</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Todo lo que el equipo debe averiguar, agrupado por medio: así se preparan juntas todas las preguntas de la encuesta, todas las entrevistas,
          todos los research con IA, etc. Incluye las tareas creadas y los datos pendientes de las respuestas [H] y [P]: las tuyas, y las de los demás cuando se publica la matriz de esa fase.
        </p>
      </div>
      <nav aria-label="Medios" className="flex flex-wrap gap-2 print:hidden">
        {groups.map((g) => (
          <a key={g.m ?? "none"} href={`#m-${g.m ?? "none"}`} className="rounded-full border px-3 py-1 text-sm text-muted-foreground hover:text-foreground">
            {g.m ? METHODS[g.m].label : "Sin medio"} <span className="text-foreground">{g.tasks.length + g.pending.length}</span>
          </a>
        ))}
      </nav>
      {!groups.length && <p className="rounded-xl border bg-card p-4 text-sm">Todavía no hay tareas ni datos pendientes publicados.</p>}
      {groups.map((g) => (
        <section key={g.m ?? "none"} id={`m-${g.m ?? "none"}`} className="scroll-mt-20 space-y-3 rounded-xl border bg-card p-4">
          <div>
            <h2 className="text-lg font-black text-navy">{g.m ? METHODS[g.m].label : "Sin medio asignado"}</h2>
            <p className="text-xs text-muted-foreground">{g.m ? METHODS[g.m].help : "Elige un medio al crear la tarea o en la respuesta."}</p>
          </div>
          {g.tasks.length > 0 && (
            <div>
              <h3 className="text-sm font-bold">Tareas ({g.tasks.length})</h3>
              <ul className="mt-1 divide-y text-sm">
                {g.tasks.map((t) => (
                  <li key={t.id} className="py-2">
                    <p className="font-semibold">{t.title}</p>
                    {t.detail && <p className="text-muted-foreground">{t.detail}</p>}
                    <p className="text-xs text-muted-foreground">
                      {[phaseLabel(t.phase_number), (t.venture_members as unknown as { full_name: string } | null)?.full_name ?? t.assignee_text ?? "Sin responsable", t.due_date ?? "sin fecha", STATUS[t.status] ?? t.status].filter(Boolean).join(" · ")}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {g.pending.length > 0 && (
            <div>
              <h3 className="text-sm font-bold">Datos pendientes en las respuestas ({g.pending.length})</h3>
              <ul className="mt-1 divide-y text-sm">
                {g.pending.map((p) => (
                  <li key={p.phase + p.prompt} className="py-2">
                    <p className="font-semibold"><span className="text-muted-foreground">{phaseLabel(p.phase)} · </span>{p.prompt}</p>
                    <ul className="mt-1 space-y-0.5">{p.items.map((i, k) => <li key={k}><strong>{i.who}:</strong> {i.text}</li>)}</ul>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
