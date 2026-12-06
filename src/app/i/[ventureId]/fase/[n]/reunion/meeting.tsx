"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { StateChip } from "@/components/state-chip";
import { TagChip } from "@/components/tag-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { onlyMethods, type BlockType, type ConsolidationState, type Tag } from "@/method/blueprint";
import type { ProposedTask } from "@/lib/consolidate";
import { BlockEditor } from "@/components/block-editor";
import { confirmRow, createTask, sendMeetingSummary } from "../phase-actions";

type Point = {
  rowId: string | null; questionId: string; prompt: string; status: ConsolidationState; kind: "dato" | "decision" | null;
  agreement: string; agreed: boolean; stars: number; answers: { name: string; body: string; tag: Tag | null }[];
  dispute: boolean; resolution: "dato" | "decision" | null; proposal: ProposedTask | null;
};

type MeetingBlock = { id: string; type: string; title: string; config: Record<string, unknown>; responses: { name: string; data: Record<string, unknown> }[] };

export function Meeting({ ventureId, phase, round, agenda, points, members, canEdit, blocks }: {
  ventureId: string; phase: number; round: number; agenda: { key: string; label: string; minutes: number }[];
  points: Point[]; members: { id: string; name: string }[]; canEdit: boolean; blocks: MeetingBlock[];
}) {
  return (
    <div className="space-y-6">
      <Timer agenda={agenda} storageKey={`wb-timer-${ventureId}-${phase}-${round}`} />
      <Points ventureId={ventureId} phase={phase} points={points} members={members} canEdit={canEdit} hasBlocks={blocks.length > 0} />
      {blocks.length > 0 && (
        <section className="space-y-3" aria-label="Bloques de la fase">
          <h2 className="text-lg font-black text-navy">Respuestas de los bloques</h2>
          {blocks.map((b) => (
            <details key={b.id} className="rounded-xl border bg-card p-4" open={points.length === 0}>
              <summary className="cursor-pointer font-bold">{b.title}</summary>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">
                {b.responses.length === 0 && <p className="text-sm">Nadie envió este bloque.</p>}
                {b.responses.map((r) => (
                  <div key={r.name} className="rounded-lg border p-3">
                    <p className="mb-2 font-extrabold text-navy">{r.name}</p>
                    <BlockEditor type={b.type as BlockType} config={b.config} data={r.data} />
                  </div>
                ))}
              </div>
            </details>
          ))}
        </section>
      )}
      {canEdit && (
        <ActionButton action={sendMeetingSummary.bind(null, ventureId, phase, round)} label="Enviar resumen post-reunión" variant="outline" done="Resumen enviado al equipo." />
      )}
    </div>
  );
}

/** Agenda with per-segment countdown. State is per-browser (the facilitator's screen). */
function Timer({ agenda, storageKey }: { agenda: { key: string; label: string; minutes: number }[]; storageKey: string }) {
  const [seg, setSeg] = useState(0);
  const [left, setLeft] = useState(agenda[0]?.minutes * 60 || 0);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (s) { setSeg(s.seg); setLeft(s.left); }
    } catch { /* storage unavailable */ }
  }, [storageKey]);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => { try { localStorage.setItem(storageKey, JSON.stringify({ seg, left })); } catch { /* ignore */ } }, [seg, left, storageKey]);
  const jump = (i: number) => { setSeg(i); setLeft(agenda[i].minutes * 60); setRunning(false); };
  const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
  const total = agenda.reduce((m, a) => m + a.minutes, 0);

  return (
    <section className="space-y-3 rounded-xl border border-foreground/20 bg-card p-4" aria-labelledby="agenda-title">
      <h2 id="agenda-title" className="text-lg font-black text-navy">Agenda ({total} min)</h2>
      <ol className="grid gap-2 sm:grid-cols-3">
        {agenda.map((a, i) => (
          <li key={a.key}>
            <button onClick={() => jump(i)} aria-current={i === seg ? "step" : undefined}
              className={`w-full rounded-lg border p-2 text-left text-sm ${i === seg ? "border-gold bg-gold/20 font-extrabold" : i < seg ? "border-green" : "border-border"}`}>
              {i < seg ? "✔ " : ""}{a.label} · {a.minutes} min
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <p className={`font-mono text-4xl font-black ${left === 0 ? "text-red" : "text-navy"}`} role="timer" aria-live="off">{mm}:{ss}</p>
        <Button onClick={() => setRunning(!running)}>{running ? "Pausar" : "Iniciar"}</Button>
        <Button variant="outline" disabled={seg >= agenda.length - 1} onClick={() => jump(seg + 1)}>Siguiente segmento →</Button>
        {left === 0 && <p className="font-bold text-red">⏰ Tiempo del segmento cumplido</p>}
      </div>
    </section>
  );
}

function Points({ ventureId, phase, points, members, canEdit, hasBlocks }: { ventureId: string; phase: number; points: Point[]; members: { id: string; name: string }[]; canEdit: boolean; hasBlocks: boolean }) {
  const [i, setI] = useState(0);
  if (!points.length) return <p className="rounded-xl border bg-card p-4">No hay preguntas con diferencias ni “nadie sabe” en esta fase.{hasBlocks ? " Revisen juntos las respuestas de los bloques." : " ✔"}</p>;
  const p = points[Math.min(i, points.length - 1)];
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="pt-title">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold">Punto {i + 1} de {points.length} · {points.filter((x) => x.agreed).length} con acuerdo</p>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={i === 0} onClick={() => setI(i - 1)}>← Anterior</Button>
          <Button size="sm" variant="outline" disabled={i >= points.length - 1} onClick={() => setI(i + 1)}>Siguiente →</Button>
        </div>
      </div>
      <PointEditor key={p.questionId} ventureId={ventureId} phase={phase} p={p} members={members} canEdit={canEdit} />
    </section>
  );
}

function PointEditor({ ventureId, phase, p, members, canEdit }: { ventureId: string; phase: number; p: Point; members: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [kind, setKind] = useState(p.kind);
  const [agreement, setAgreement] = useState(p.agreement);
  const [resolution, setResolution] = useState(p.resolution);
  const [task, setTask] = useState({ title: p.proposal?.title ?? `Averiguar: ${p.prompt.slice(0, 80)}`, owner: "", free: "", due: p.proposal?.suggested_due_date ?? "" });
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (patch: Parameters<typeof confirmRow>[2]) => start(async () => {
    if (!p.rowId) return setMsg("⚠ Esta pregunta no tiene fila de consolidación.");
    const r = await confirmRow(ventureId, p.rowId, patch);
    setMsg(r.ok ? "✔ Guardado" : `⚠ ${r.error}`);
    router.refresh();
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StateChip state={p.status} />{p.stars > 0 && <span className="text-sm font-bold">★ {p.stars}</span>}
      </div>
      <h3 id="pt-title" className="text-xl font-black text-navy">{p.prompt}</h3>
      <ul className="space-y-1 text-sm">{p.answers.map((a) => <li key={a.name}><TagChip tag={a.tag} /> <strong>{a.name}:</strong> {a.body || "(sin respuesta)"}</li>)}</ul>
      {p.dispute && (
        <fieldset className="rounded-lg border border-orange/40 p-3">
          <legend className="px-1 text-sm font-bold text-orange">⚖ Clasificación en disputa: unos lo etiquetaron [D] y otros [C]/[H]/[P]</legend>
          {canEdit ? (
            <div className="mt-1 flex flex-wrap gap-2">
              {(["decision", "dato"] as const).map((k) => (
                <Button key={k} variant={resolution === k ? "default" : "outline"} aria-pressed={resolution === k} disabled={pending}
                  onClick={() => { setResolution(k); setKind(k); save({ dispute_resolution: k }); }}>
                  {k === "decision" ? "Se queda como decisión" : "Se vuelve dato por validar"}
                </Button>
              ))}
            </div>
          ) : <p className="text-sm">{resolution ? (resolution === "dato" ? "Se volvió dato por validar." : "Se quedó como decisión.") : "El equipo lo decide en la reunión."}</p>}
        </fieldset>
      )}
      {canEdit && (
        <>
          {!p.dispute && <fieldset>
            <legend className="text-sm font-bold">¿Es un dato que se puede averiguar o una decisión que debemos tomar?</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {(["dato", "decision"] as const).map((k) => (
                <Button key={k} variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} disabled={pending}
                  onClick={() => { setKind(k); save({ difference_kind: k, status: p.status === "coinciden" ? "coinciden" : "difieren" }); }}>
                  {k === "dato" ? "Dato a averiguar" : "Decisión"}
                </Button>
              ))}
            </div>
          </fieldset>}
          <label className="block text-sm font-bold">Acuerdo o decisión registrada
            <Textarea rows={2} value={agreement} onChange={(e) => setAgreement(e.target.value)} placeholder="Qué acordamos, o quién decide y cuándo" />
          </label>
          <Button disabled={pending || !agreement.trim()} onClick={() => save({ agreement: agreement.trim() })}>Registrar acuerdo</Button>
          {(p.dispute ? resolution === "dato" : kind === "dato" || p.status === "nadie_sabe" || p.status === "incompleto") && (
            <div className="space-y-2 rounded-lg border border-dashed p-3">
              <p className="text-sm font-bold">Crear tarea (responsable y fecha)</p>
              <Input aria-label="Título de la tarea" value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} />
              <div className="grid gap-2 sm:grid-cols-3">
                <select aria-label="Responsable" className="h-9 rounded-lg border px-2 text-sm" value={task.owner} onChange={(e) => setTask({ ...task, owner: e.target.value })}>
                  <option value="">Responsable…</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <Input aria-label="Responsable externo" placeholder="o texto libre" value={task.free} onChange={(e) => setTask({ ...task, free: e.target.value })} />
                <Input aria-label="Fecha de la tarea" type="date" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} />
              </div>
              <Button variant="outline" disabled={pending} onClick={() => start(async () => {
                const r = await createTask(ventureId, {
                  phase, title: task.title, detail: p.proposal?.detail, done_criteria: p.proposal?.done_criteria, methods: onlyMethods(p.proposal?.methods),
                  assignee_member_id: task.owner || null, assignee_text: task.owner ? null : task.free, due_date: task.due || null, question_id: p.questionId,
                  source: "human",
                });
                setMsg(r.ok ? "✔ Tarea creada" : `⚠ ${r.error}`);
              })}>Crear tarea</Button>
            </div>
          )}
        </>
      )}
      {msg && <p role="status" className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
