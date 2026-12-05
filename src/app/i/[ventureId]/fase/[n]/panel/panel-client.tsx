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
import { confirmRow, createTask, newRound, recordDecision, savePressReleaseV1, toggleChecklist } from "../phase-actions";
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
  candidate_agreement: string | null; agreement: string | null; source: string; confirmed: boolean;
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

export function ProposedTasks({ ventureId, phase, members, items, source, defaultDue }: {
  ventureId: string; phase: number; members: { id: string; name: string }[]; items: { question_id: string; title: string; detail: string; suggested_owner?: string; methods?: Method[] }[]; source: string; defaultDue?: string;
}) {
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4">
      <h3 className="font-black text-navy">Tareas propuestas ({items.length}) <span className="text-xs font-bold">{source === "claude" ? "Propuesto por Claude" : "Propuesta automática"}</span></h3>
      <p className="text-sm">Asigna responsable y fecha para crearlas (por defecto, la fecha de la reunión de esta fase: se resuelven antes o en la reunión). También puedes hacerlo durante la reunión.</p>
      <ul className="space-y-2">{items.map((t) => <TaskProposal key={t.question_id + t.title} ventureId={ventureId} phase={phase} members={members} t={t} defaultDue={defaultDue} source={source === "claude" ? "claude" : "auto"} />)}</ul>
    </section>
  );
}

function TaskProposal({ ventureId, phase, members, t, defaultDue, source }: { ventureId: string; phase: number; members: { id: string; name: string }[]; t: { question_id: string; title: string; detail: string; suggested_owner?: string; methods?: Method[] }; defaultDue?: string; source: "claude" | "auto" }) {
  const [owner, setOwner] = useState("");
  const [free, setFree] = useState(t.suggested_owner ?? "");
  const [due, setDue] = useState(defaultDue ?? "");
  const [methods, setMethods] = useState<Method[]>(onlyMethods(t.methods));
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <li className="rounded-lg border p-3 text-sm">
      <p className="font-semibold">{t.title}</p>
      {t.detail && <p className="text-muted-foreground">{t.detail}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="Medio para obtener la evidencia">
        <span className="mr-1 text-xs font-semibold text-muted-foreground">Medio:</span>
        {METHOD_KEYS.map((m) => {
          const on = methods.includes(m);
          return (
            <button key={m} type="button" aria-pressed={on} title={METHODS[m].help} disabled={!!msg}
              onClick={() => setMethods(on ? methods.filter((x) => x !== m) : [...methods, m])}
              className={`rounded-full border px-2 py-0.5 text-xs transition ${on ? "border-blue/50 bg-blue/15 font-semibold text-blue" : "border-border text-muted-foreground hover:text-foreground"}`}>
              {METHODS[m].label}
            </button>
          );
        })}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-4">
        <select aria-label="Responsable" className="h-9 rounded border px-1" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Responsable…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <Input aria-label="O responsable externo" placeholder="o texto libre (p. ej. abogado)" value={free} onChange={(e) => setFree(e.target.value)} />
        <Input aria-label="Fecha" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        <Button size="sm" disabled={pending || !!msg} onClick={() => start(async () => {
          const r = await createTask(ventureId, { phase, title: t.title, detail: t.detail, assignee_member_id: owner || null, assignee_text: owner ? null : free, due_date: due || null, question_id: t.question_id || null, source, methods });
          setMsg(r.ok ? "✔ Tarea creada" : `⚠ ${r.error}`);
        })}>{msg ?? "Crear tarea"}</Button>
      </div>
    </li>
  );
}

export function NewRoundForm({ ventureId, phase, questions }: { ventureId: string; phase: number; questions: { id: string; prompt: string; pending: boolean }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(questions.filter((q) => q.pending).map((q) => q.id));
  const [due, setDue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) return <Button variant="outline" onClick={() => setOpen(true)}>Abrir nueva ronda corta (solo lo pendiente)</Button>;
  return (
    <div className="space-y-2 rounded-lg border border-blue/40 p-3">
      <p className="text-sm font-bold">Preguntas de la ronda corta (lo acordado queda atrás):</p>
      <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
        {questions.map((q) => (
          <li key={q.id}><label className="flex gap-2"><input type="checkbox" checked={sel.includes(q.id)} onChange={(e) => setSel(e.target.checked ? [...sel, q.id] : sel.filter((x) => x !== q.id))} />{q.prompt}</label></li>
        ))}
      </ul>
      <label className="block text-sm font-semibold">Nueva fecha límite <Input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></label>
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => start(async () => {
          const r = await newRound(ventureId, phase, sel, due ? new Date(due).toISOString() : "");
          if (!r.ok) setErr(r.error); else { setOpen(false); router.refresh(); }
        })}>Abrir ronda</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
      {err && <p className="text-sm font-semibold text-red">⚠ {err}</p>}
    </div>
  );
}

export function DecisionForm({ ventureId }: { ventureId: string }) {
  const router = useRouter();
  const [d, setD] = useState<string>("");
  const [plan, setPlan] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-sm">Registra lo que <strong>el grupo</strong> decidió en la reunión final. Claude no decide ni puntúa.</p>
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

export function PressReleaseV1({ ventureId, initial }: { ventureId: string; initial: BlockData | null }) {
  const [data, setData] = useState<BlockData>(initial ?? {});
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="text-lg font-black text-navy">Comunicado de prensa consolidado v1</h2>
      <p className="text-sm">Únelo a partir de los comunicados del equipo (ver la matriz → Bloques). Es una casilla de la puerta de la Fase 1 y la base de la revisión de coherencia de la Fase 5.</p>
      <BlockEditor type="press_release" data={data} onChange={setData} />
      <Button variant="gold" disabled={pending} onClick={() => start(async () => { const r = await savePressReleaseV1(ventureId, data); setMsg(r.ok ? "✔ Guardado" : `⚠ ${r.error}`); })}>Guardar comunicado v1</Button>
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </section>
  );
}
