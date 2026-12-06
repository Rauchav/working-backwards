"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { StateChip } from "@/components/state-chip";
import { TagChip } from "@/components/tag-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CONSOLIDATION_STATES, DECISIONS, METHODS, METHOD_KEYS, onlyMethods, type ConsolidationState, type Method, type Tag } from "@/method/blueprint";
import { closePhase, confirmRow, createTask, createTasks, newRound, recordDecision, reviewDoubt, savePressReleaseV1, toggleChecklist } from "../phase-actions";
import type { Doubt, DoubtItem } from "@/lib/doubts";
import { meetingWarning } from "@/lib/schedule";
import type { Findings, PressProvenance, ProposedTask } from "@/lib/consolidate";
import { BlockEditor } from "@/components/block-editor";
import type { BlockData } from "@/lib/validation";
import { fillAllWithSample, setRealAi, skipDeadline } from "./test-actions";

export function TestTools({ ventureId, phase, status, aiMock, aiAvailable }: { ventureId: string; phase: number; status: string; aiMock: boolean; aiAvailable: boolean }) {
  return (
    <section className="space-y-2 rounded-xl border border-dashed border-orange/40 bg-card p-4">
      <p className="text-sm font-extrabold">Herramientas de prueba</p>
      {status === "open" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <ActionButton action={fillAllWithSample.bind(null, ventureId, phase)} label="Rellenar y enviar a todos con ejemplos" variant="outline" size="sm" />
          <ActionButton action={skipDeadline.bind(null, ventureId, phase)} label="Acelerar tiempo: vencer la fecha límite" variant="outline" size="sm" />
        </div>
      )}
      <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center">
        <span>Claude en esta idea: <strong>{aiMock ? "simulado (sin costo)" : "real (con costo)"}</strong></span>
        {aiAvailable ? (
          <ActionButton action={setRealAi.bind(null, ventureId, aiMock)} label={aiMock ? "Usar Claude real" : "Volver al modo simulado"} variant="outline" size="sm"
            done={aiMock ? "Listo: la próxima consolidación usará Claude real." : "Listo: modo simulado."} />
        ) : <span className="text-muted-foreground">(la API de Claude no está configurada en este servidor)</span>}
      </div>
    </section>
  );
}

export function Checklist({ ventureId, phase, round, items: initial }: { ventureId: string; phase: number; round: number; items: { label: string; done: boolean }[] }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <ul className="space-y-1">
      {items.map((it, i) => (
        <li key={it.label}>
          <label className="flex items-start gap-2 text-sm font-semibold">
            <input type="checkbox" className="mt-0.5 size-5" checked={it.done} disabled={pending}
              onChange={(e) => { const done = e.target.checked; setItems(items.map((x, j) => (j === i ? { ...x, done } : x))); start(async () => { await toggleChecklist(ventureId, phase, round, i, done); router.refresh(); }); }} />
            {it.label}
          </label>
        </li>
      ))}
    </ul>
  );
}

type ReviewRow = {
  id: string; prompt: string; section: string; status: ConsolidationState; difference_kind: "dato" | "decision" | null;
  candidate_agreement: string | null; agreement: string | null; source: string; confirmed: boolean; tag_dispute?: boolean; dispute_resolution?: string | null;
  quality_alerts: { name: string; message: string }[]; suggested_tags: { name: string; from: Tag | null; to: Tag; reason: string }[];
  person_summaries: { name: string; tag: Tag | null; text: string; summary?: string }[];
};

export function ReviewRows({ ventureId, rows, coherence }: {
  ventureId: string; rows: ReviewRow[]; coherence: { press_release_quote: string; answer_quote: string; who: string; note: string }[];
}) {
  const alerts = rows.flatMap((r) => r.quality_alerts.map((a) => ({ ...a, prompt: r.prompt })));
  const tags = rows.flatMap((r) => r.suggested_tags.map((t) => ({ ...t, prompt: r.prompt })));
  return (
    <>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="font-black text-navy">Alertas de calidad ({alerts.length})</h3>
        {!alerts.length ? <p className="text-sm">✔ Sin alertas.</p> : (
          <ul className="space-y-1 text-sm">{alerts.map((a, i) => <li key={i}>⚠ <strong>{a.name}</strong> en “{a.prompt}”: {a.message}</li>)}</ul>
        )}
      </section>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="font-black text-navy">Etiquetas sugeridas ({tags.length})</h3>
        {!tags.length ? <p className="text-sm">✔ Ninguna.</p> : (
          <ul className="space-y-1 text-sm">{tags.map((t, i) => <li key={i}><strong>{t.name}</strong> en “{t.prompt}”: <TagChip tag={t.from} /> → <TagChip tag={t.to} /> {t.reason} <span className="text-xs text-muted-foreground">(se lo comentas en la reunión: no cambias respuestas ajenas)</span></li>)}</ul>
        )}
      </section>
      <section className="space-y-2 rounded-xl border bg-card p-4">
        <h3 className="font-black text-navy">Contradicciones comunicado ↔ respuestas ({coherence.length})</h3>
        {!coherence.length ? <p className="text-sm">Sin contradicciones detectadas (la consolidación sin IA no revisa coherencia).</p> : (
          <ul className="space-y-2 text-sm">
            {coherence.map((c, i) => (
              <li key={i} className="rounded-lg border p-2">
                <p><strong>Comunicado:</strong> “{c.press_release_quote}”</p>
                <p><strong>{c.who}:</strong> “{c.answer_quote}”</p>
                <p className="text-muted-foreground">{c.note}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <h3 className="font-black text-navy">Estado de cada pregunta</h3>
        <ul className="space-y-3">{rows.map((r) => <RowEditor key={r.id} ventureId={ventureId} row={r} />)}</ul>
      </section>
    </>
  );
}

function RowEditor({ ventureId, row }: { ventureId: string; row: ReviewRow }) {
  const router = useRouter();
  const [status, setStatus] = useState(row.status);
  const [kind, setKind] = useState(row.difference_kind);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{row.prompt}</p>
        <span className="text-xs font-bold">{row.confirmed ? "✔ Confirmado por ti" : row.source === "claude" ? "Propuesto por Claude" : "Propuesta automática"}</span>
      </div>
      <ul className="mt-1 space-y-0.5 text-sm">
        {row.person_summaries.map((p) => <li key={p.name}><TagChip tag={p.tag} /> <strong>{p.name}:</strong> {p.summary ?? p.text}</li>)}
      </ul>
      {row.tag_dispute && (
        <p className="mt-1 text-sm font-semibold text-orange">
          ⚖ Clasificación en disputa (unos [D], otros [C]/[H]/[P]): {row.dispute_resolution ? `el equipo decidió: ${row.dispute_resolution === "dato" ? "dato por validar" : "se queda como decisión"}` : "va primero en la agenda; el equipo decide en la reunión."}
        </p>
      )}
      {row.candidate_agreement && <p className="mt-1 text-sm"><strong>Acuerdo candidato:</strong> {row.candidate_agreement}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="text-sm font-semibold">Estado{" "}
          <select className="h-8 rounded border px-1" value={status} onChange={(e) => setStatus(e.target.value as ConsolidationState)}>
            {Object.entries(CONSOLIDATION_STATES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
          </select>
        </label>
        {status === "difieren" && (
          <label className="text-sm font-semibold">Tipo{" "}
            <select className="h-8 rounded border px-1" value={kind ?? ""} onChange={(e) => setKind((e.target.value || null) as typeof kind)}>
              <option value="">—</option><option value="dato">Dato a averiguar</option><option value="decision">Decisión</option>
            </select>
          </label>
        )}
        <StateChip state={status} />
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => {
          const r = await confirmRow(ventureId, row.id, { status, difference_kind: status === "difieren" ? kind : null });
          setErr(r.ok ? null : r.error); router.refresh();
        })}>Confirmar</Button>
      </div>
      {err && <p className="text-sm font-semibold text-red">⚠ {err}</p>}
    </li>
  );
}

export type MemberOpt = { id: string; user_id: string; name: string };
type Draft = { key: string; t: ProposedTask; title: string; detail: string; done_criteria: string; methods: Method[]; owner: string; free: string; due: string; created: boolean };

/** Claude's (or the automatic) task proposals, prefilled and editable; confirmed one by one or all at once. */
export function ProposedTasks({ ventureId, phase, members, items, source, existing, canEdit = true }: {
  ventureId: string; phase: number; members: MemberOpt[]; items: ProposedTask[]; source: string; existing: { title: string; question_id: string | null }[]; canEdit?: boolean;
}) {
  const router = useRouter();
  const memberOf = (uid?: string | null) => members.find((m) => m.user_id === uid)?.id ?? "";
  const [drafts, setDrafts] = useState<Draft[]>(() => items.map((t, i) => ({
    key: `${t.question_id}-${i}`, t, title: t.title, detail: t.detail, done_criteria: t.done_criteria ?? "", methods: onlyMethods(t.methods),
    owner: memberOf(t.suggested_owner), free: "", due: t.suggested_due_date ?? "",
    created: existing.some((e) => e.title === t.title || (!!t.question_id && e.question_id === t.question_id)),
  })));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (key: string, patch: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const toNew = (d: Draft) => ({
    phase, title: d.title, detail: d.detail, done_criteria: d.done_criteria, assignee_member_id: d.owner || null, assignee_text: d.owner ? null : d.free,
    due_date: d.due || null, question_id: d.t.question_id || null, source: (source === "claude" ? "claude" : "auto") as "claude" | "auto", methods: d.methods,
  });
  const create = (ds: Draft[]) => start(async () => {
    const r = ds.length === 1 ? await createTask(ventureId, toNew(ds[0])) : await createTasks(ventureId, ds.map(toNew));
    if (r.ok) setDrafts((all) => all.map((d) => (ds.some((x) => x.key === d.key) ? { ...d, created: true } : d)));
    setMsg(r.ok ? `✔ ${ds.length} tarea(s) creada(s)` : `⚠ ${r.error}`);
    router.refresh();
  });
  const left = drafts.filter((d) => !d.created);
  const incomplete = left.filter((d) => !(d.owner || d.free.trim()) || !d.due).length;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="ptasks">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="ptasks" className="font-black text-navy">Tareas propuestas ({items.length}) <span className="text-xs font-bold">{source === "claude" ? "Propuesto por Claude" : "Propuesta automática"}</span></h3>
        {canEdit && left.length > 0 && (
          <Button variant="gold" disabled={pending} onClick={() => create(left)}>Crear todas las tareas ({left.length})</Button>
        )}
      </div>
      <p className="text-sm">Revisa y corrige responsable, fecha y medio: se confirman en la reunión. {incomplete > 0 && <strong>{incomplete} sin responsable o fecha.</strong>}</p>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
      <ul className="space-y-3">
        {drafts.map((d) => (
          <li key={d.key} className={`rounded-lg border p-3 text-sm ${d.created ? "opacity-60" : ""}`}>
            {d.created ? <p className="font-semibold">✔ {d.title} <span className="text-xs text-muted-foreground">(ya creada)</span></p> : (
              <fieldset disabled={!canEdit || pending} className="space-y-2">
                <Input aria-label="Título" value={d.title} onChange={(e) => set(d.key, { title: e.target.value })} className="font-semibold" />
                <Textarea aria-label="Pasos concretos" rows={2} value={d.detail} onChange={(e) => set(d.key, { detail: e.target.value })} />
                <label className="block text-xs font-semibold text-muted-foreground">Qué resultado cierra la duda
                  <Input value={d.done_criteria} onChange={(e) => set(d.key, { done_criteria: e.target.value })} />
                </label>
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Medio para obtener la evidencia">
                  <span className="mr-1 text-xs font-semibold text-muted-foreground">Medio:</span>
                  {METHOD_KEYS.map((m) => {
                    const on = d.methods.includes(m);
                    return (
                      <button key={m} type="button" aria-pressed={on} title={METHODS[m].help}
                        onClick={() => set(d.key, { methods: on ? d.methods.filter((x) => x !== m) : [...d.methods, m] })}
                        className={`rounded-full border px-2 py-0.5 text-xs transition ${on ? "border-blue/50 bg-blue/15 font-semibold text-blue" : "border-border text-muted-foreground hover:text-foreground"}`}>
                        {METHODS[m].label}
                      </button>
                    );
                  })}
                </div>
                {d.t.method_reason && <p className="text-xs text-muted-foreground">Por qué este medio: {d.t.method_reason}</p>}
                <div className="grid gap-2 sm:grid-cols-4">
                  <select aria-label="Responsable" className="h-9 rounded border bg-transparent px-1" value={d.owner} onChange={(e) => set(d.key, { owner: e.target.value })}>
                    <option value="">Responsable…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select>
                  <Input aria-label="O responsable externo" placeholder="o texto libre (p. ej. abogado)" value={d.free} onChange={(e) => set(d.key, { free: e.target.value })} />
                  <Input aria-label="Fecha" type="date" value={d.due} onChange={(e) => set(d.key, { due: e.target.value })} />
                  <Button size="sm" variant="outline" onClick={() => create([d])}>Confirmar esta</Button>
                </div>
              </fieldset>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

const toIso = (local: string) => (local ? new Date(local).toISOString() : "");

/**
 * "Cerrar reunión": (1) every open task has owner and date, (2) the next meeting is defined. With pending items it is a
 * validation meeting (short round with only those questions); without them and with a unanimous gate, the next phase is scheduled and opened.
 */
export function CloseMeeting({ ventureId, phase, round, questions, pendingCount, total, gateUnanimous, openTasks, tasksMissing, blocksOnly }: {
  ventureId: string; phase: number; round: number; questions: { id: string; prompt: string; preselect: boolean }[];
  pendingCount: number; total: number; gateUnanimous: boolean; openTasks: { title: string; due: string | null }[]; tasksMissing: string[]; blocksOnly: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"validacion" | "siguiente">(pendingCount > 0 && !blocksOnly ? "validacion" : "siguiente");
  const [sel, setSel] = useState(questions.filter((q) => q.preselect).map((q) => q.id));
  const [due, setDue] = useState("");
  const [meeting, setMeeting] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const warn = meetingWarning(toIso(meeting), openTasks.map((t) => t.due));
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) => start(async () => {
    setErr(null);
    const r = await fn();
    if (!r.ok) setErr(r.error ?? "Error"); else router.refresh();
  });
  const next = phase === 0 ? "Fase 1" : `Fase ${phase + 1}`;
  return (
    <section className="space-y-4 rounded-xl border border-gold/40 bg-card p-4" aria-labelledby="close-mtg">
      <div>
        <h2 id="close-mtg" className="text-lg font-black text-navy">Cerrar reunión</h2>
        <p className="text-sm font-semibold">
          {total > 0 && `Ronda ${round}: quedan ${pendingCount} de ${total} pendientes. `}
          {pendingCount === 0 && gateUnanimous ? "✔ Listo para cerrar la fase." : !gateUnanimous ? "La puerta aún no es unánime." : ""}
        </p>
      </div>
      <div>
        <p className="text-sm font-bold">1. Responsables y fechas de las tareas</p>
        {tasksMissing.length === 0
          ? <p className="text-sm">✔ Todas las tareas abiertas tienen responsable y fecha ({openTasks.length}).</p>
          : <p className="text-sm text-orange">⚠ Sin responsable o fecha: {tasksMissing.join(" · ")}. Complétalas en Tareas propuestas o en el tablero de Tareas.</p>}
      </div>
      <div className="space-y-2">
        <p className="text-sm font-bold">2. Siguiente reunión</p>
        {!blocksOnly && phase < 5 && (
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tipo de siguiente reunión">
            {([["validacion", "Reunión de validación (ronda corta)"], ["siguiente", `Abrir la ${next}`]] as const).map(([k, label]) => (
              <Button key={k} role="radio" aria-checked={mode === k} variant={mode === k ? "default" : "outline"} size="sm" onClick={() => setMode(k)}>{label}</Button>
            ))}
          </div>
        )}
        {mode === "validacion" && (
          <>
            {openTasks.length > 0 && <p className="text-xs text-muted-foreground">Tareas que siguen sin cerrar: {openTasks.map((t) => t.title).join(" · ")}</p>}
            <p className="text-sm">Preguntas de la ronda (preseleccionadas: con tareas abiertas o sin “coinciden”):</p>
            <ul className="max-h-56 space-y-1 overflow-y-auto text-sm">
              {questions.map((q) => (
                <li key={q.id}><label className="flex gap-2"><input type="checkbox" checked={sel.includes(q.id)} onChange={(e) => setSel(e.target.checked ? [...sel, q.id] : sel.filter((x) => x !== q.id))} />{q.prompt}</label></li>
              ))}
            </ul>
          </>
        )}
        {phase < 5 && (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm font-semibold">{mode === "validacion" ? "Fecha límite de respuestas de la ronda" : `Fecha límite de la ${next}`}
              <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            <label className="text-sm font-semibold">{mode === "validacion" ? "Reunión de validación" : `Reunión de la ${next}`}
              <Input type="datetime-local" value={meeting} onChange={(e) => setMeeting(e.target.value)} />
            </label>
          </div>
        )}
        {warn && <p className="text-sm font-semibold text-orange">⚠ {warn}</p>}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {mode === "validacion" ? (
          <Button variant="gold" size="lg" disabled={pending} onClick={() => run(() => newRound(ventureId, phase, sel, toIso(due), toIso(meeting)))}>Cerrar reunión y abrir ronda de validación</Button>
        ) : (
          <Button variant="gold" size="lg" disabled={pending || !gateUnanimous} onClick={() => run(() => closePhase(ventureId, phase, undefined, { due: toIso(due), meeting: toIso(meeting) }))}>
            Cerrar reunión y cerrar {phase === 0 ? "la Preparación" : `la Fase ${phase}`}
          </Button>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Forzar cierre (con motivo escrito)</summary>
        <div className="mt-2 space-y-2">
          <Textarea rows={2} placeholder="Motivo del cierre forzado (queda registrado)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button variant="destructive" disabled={pending || !reason.trim()} onClick={() => run(() => closePhase(ventureId, phase, reason.trim(), { due: toIso(due), meeting: toIso(meeting) }))}>Forzar cierre</Button>
        </div>
      </details>
      {err && <p role="alert" className="text-sm font-semibold text-red">⚠ {err}</p>}
    </section>
  );
}

/** Agreements, disagreements and unknowns (who does not know). */
export function FindingsList({ f }: { f: Findings }) {
  return (
    <section className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-3" aria-label="Acuerdos, desacuerdos y desconocimiento">
      <div>
        <h3 className="font-black text-green">Acuerdos ({f.agreements.length})</h3>
        <ul className="mt-1 space-y-1 text-sm">{f.agreements.map((a) => <li key={a.question_id}><strong>{a.prompt}</strong> {a.text}</li>)}</ul>
      </div>
      <div>
        <h3 className="font-black text-orange">Desacuerdos ({f.disagreements.length})</h3>
        <ul className="mt-1 space-y-2 text-sm">{f.disagreements.map((d) => (
          <li key={d.question_id}><strong>{d.prompt}</strong> <span className="text-xs">{d.kind === "disputa" ? "· clasificación en disputa" : d.kind === "decision" ? "· decisión" : d.kind === "dato" ? "· dato" : ""}</span>
            <ul className="text-xs text-muted-foreground">{d.positions.map((p) => <li key={p}>{p}</li>)}</ul></li>
        ))}</ul>
      </div>
      <div>
        <h3 className="font-black text-red">Desconocimiento ({f.unknowns.length})</h3>
        <ul className="mt-1 space-y-1 text-sm">{f.unknowns.map((u) => <li key={u.question_id}><strong>{u.prompt}</strong> No sabe: {u.who.join(", ")}{u.pending.length ? `. Falta: ${u.pending.join(" · ")}` : ""}</li>)}</ul>
      </div>
    </section>
  );
}

export function DecisionForm({ ventureId, recommendation }: { ventureId: string; recommendation?: { decision: string; summary: string } | null }) {
  const router = useRouter();
  const [d, setD] = useState<string>("");
  const [plan, setPlan] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-sm">Registra lo que <strong>el grupo</strong> decidió en la reunión final. Claude solo recomienda.</p>
      {recommendation && (
        <p className="rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm">Recomendación de Claude (propuesta): <strong>{recommendation.decision}</strong>. {recommendation.summary}</p>
      )}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Decisión">
        {DECISIONS.map((x) => (
          <button key={x} role="radio" aria-checked={d === x} onClick={() => setD(x)}
            className={`rounded-xl border px-4 py-2 font-black ${d === x ? "border-foreground bg-foreground text-background" : "border-border bg-card"}`}>{x}</button>
        ))}
      </div>
      <label className="block text-sm font-semibold">Plan de los próximos 7 días<Textarea rows={4} value={plan} onChange={(e) => setPlan(e.target.value)} /></label>
      <Button variant="gold" size="xl" disabled={pending || !d} onClick={() => start(async () => {
        const r = await recordDecision(ventureId, d, plan);
        if (!r.ok) setErr(r.error); else router.refresh();
      })}>Registrar decisión</Button>
      {err && <p className="text-sm font-semibold text-red">⚠ {err}</p>}
    </div>
  );
}

export function PressReleaseV1({ ventureId, initial, source }: { ventureId: string; initial: BlockData | null; source?: string }) {
  const [data, setData] = useState<BlockData>(initial ?? {});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-black text-navy">Comunicado de prensa consolidado v1</h2>
      <p className="text-sm">{source === "claude" ? "Propuesta de Claude a partir de los comunicados individuales: edítala y guárdala para confirmarla." : "Únelo a partir de los comunicados del equipo (ver la matriz → Bloques)."} Es una casilla de la puerta de la Fase 1 y la base del informe final de la Fase 5.</p>
      <Provenance p={(data as { provenance?: PressProvenance }).provenance} />
      <BlockEditor type="press_release" data={data} onChange={setData} />
      <Button variant="gold" disabled={pending} onClick={() => start(async () => { const r = await savePressReleaseV1(ventureId, data); setMsg(r.ok ? "✔ Guardado" : `⚠ ${r.error}`); })}>Guardar comunicado v1</Button>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </section>
  );
}

function Provenance({ p }: { p?: PressProvenance }) {
  if (!p || !Object.keys(p).length) return null;
  const items = Object.entries(p);
  return (
    <details className="rounded-lg border p-3 text-sm" open>
      <summary className="cursor-pointer font-semibold">Quién aportó qué y afirmaciones por validar</summary>
      <ul className="mt-2 space-y-1">
        {items.map(([k, v]) => (
          <li key={k}><strong>{k}</strong>: {v.contributors.join(", ") || "—"}
            {v.to_validate.map((x, i) => <span key={i} className="block text-orange">⚠ Por validar: “{x.claim}” ({x.who}) — {x.reason}</span>)}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Doubts of the Preparation that this phase's data answers (Claude proposes, the Consolidator confirms) and the ones still open. */
export function DoubtReview({ ventureId, phase, items, open, published }: { ventureId: string; phase: number; items: DoubtItem[]; open: Doubt[]; published: boolean }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="doubts">
      <h2 id="doubts" className="text-lg font-black text-navy">Dudas de la Preparación</h2>
      <p className="text-sm">Claude propone respuestas solo para las dudas que los datos ya acordados o validados responden, citando la fuente. Al confirmar, quien planteó la duda recibe un correo{published ? "" : " cuando se publique la matriz"}.</p>
      {items.length === 0 && <p className="text-sm text-muted-foreground">En esta fase no hay dudas que se puedan responder con los datos confirmados.</p>}
      <ul className="space-y-3">{items.map((i) => <DoubtRow key={i.key} ventureId={ventureId} phase={phase} i={i} />)}</ul>
      {open.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Siguen abiertas ({open.length})</summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">{open.map((d) => <li key={d.key}>{d.text} <span className="text-xs text-muted-foreground">— {d.raised_by.join(", ")}{d.origin_phase ? ` · se profundiza en la Fase ${d.origin_phase}` : ""}</span></li>)}</ul>
        </details>
      )}
    </section>
  );
}

function DoubtRow({ ventureId, phase, i }: { ventureId: string; phase: number; i: DoubtItem }) {
  const router = useRouter();
  const [answer, setAnswer] = useState(i.answer);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const act = (status: "confirmed" | "discarded") => start(async () => {
    const r = await reviewDoubt(ventureId, phase, i.key, status, answer);
    setErr(r.ok ? null : r.error);
    router.refresh();
  });
  return (
    <li className={`rounded-lg border p-3 text-sm ${i.status === "discarded" ? "opacity-60" : ""}`}>
      <p className="font-semibold">“{i.text}” <span className="text-xs font-normal text-muted-foreground">— planteada por {i.raised_by.join(", ") || "—"}</span></p>
      {i.status === "proposed" ? (
        <div className="mt-2 space-y-2">
          <Textarea aria-label="Respuesta" rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => act("confirmed")}>Confirmar respuesta</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => act("discarded")}>Aún no se puede responder</Button>
          </div>
        </div>
      ) : (
        <p className="mt-1">{i.status === "confirmed" ? <><strong>✔ Respuesta:</strong> {i.answer}{i.notified ? " · correo enviado" : ""}</> : "Descartada: sigue abierta."}</p>
      )}
      <p className="mt-1 text-xs text-muted-foreground">Fuente: {i.sources.map((x) => x.label).join(" · ")}</p>
      {err && <p className="text-sm font-semibold text-red">⚠ {err}</p>}
    </li>
  );
}
