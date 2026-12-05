"use client";

import { MethodChips } from "@/components/method-chips";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bar, BarChart, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BlockEditor } from "@/components/block-editor";
import { StateChip } from "@/components/state-chip";
import { TagChip } from "@/components/tag-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CONSOLIDATION_STATES, TAGS, type BlockType, type ConsolidationState, type Tag } from "@/method/blueprint";
import { cn } from "@/lib/utils";
import { toggleStar, vote } from "../phase-actions";

export type MatrixRow = {
  id: string; prompt: string; section: string; status: ConsolidationState; difference_kind: string | null; agreement: string | null;
  candidate: string | null; confirmed: boolean; answers: { name: string; body: string; tag: Tag | null; evidence: string; pending: string; methods: string[] }[];
  stars: number; myStar: boolean;
};

const STATE_COLORS: Record<ConsolidationState, string> = { coinciden: "#34d399", difieren: "#fbbf24", nadie_sabe: "#f87171", incompleto: "#71717a" };
const TIP = { contentStyle: { background: "#18181b", border: "1px solid rgb(228 228 231 / 0.12)", borderRadius: 10, color: "#f2f2f3" }, itemStyle: { color: "#f2f2f3" }, cursor: { fill: "rgb(255 255 255 / 0.04)" } };
const TICK = { fill: "#a1a1aa", fontSize: 12 };
const TAG_COLORS: Record<Tag, string> = { C: "#34d399", H: "#7fb0ff", D: "#fbbf24", P: "#71717a" };

export function Matrix(props: {
  ventureId: string; phase: number; round: number; currentRound: number; rows: MatrixRow[]; people: string[];
  blocks: { id: string; type: string; title: string; config: Record<string, unknown>; responses: { name: string; data: Record<string, unknown> }[] }[];
  coherence: { press_release_quote: string; answer_quote: string; who: string; note: string }[];
  tasks: { id: string; title: string; status: string; due: string | null; who: string }[];
  gate: { id: string; text: string; votes: { name: string; accepted: boolean; comment: string }[]; mine: { accepted: boolean; comment: string } | null }[];
  canVote: boolean; canStar: boolean;
}) {
  const { rows, people } = props;
  const [filter, setFilter] = useState<ConsolidationState | "all" | "stars">("all");
  const [section, setSection] = useState("all");
  const sections = [...new Set(rows.map((r) => r.section))];
  const shown = rows.filter((r) => (filter === "all" || (filter === "stars" ? r.stars > 0 : r.status === filter)) && (section === "all" || r.section === section));

  const donut = useMemo(() => (Object.keys(CONSOLIDATION_STATES) as ConsolidationState[])
    .map((k) => ({ key: k, name: CONSOLIDATION_STATES[k].label, value: rows.filter((r) => r.status === k).length })).filter((x) => x.value), [rows]);
  const bars = useMemo(() => people.map((name) => ({
    name, ...Object.fromEntries((Object.keys(TAGS) as Tag[]).map((t) => [t, rows.filter((r) => r.answers.find((a) => a.name === name)?.tag === t).length])),
  })), [people, rows]);
  const scorecard = props.blocks.find((b) => b.type === "scorecard");

  return (
    <div className="space-y-6">
      {rows.length === 0 && (
        <p className="rounded-xl border bg-card p-4 text-sm font-semibold">Esta fase solo tiene bloques, sin preguntas que consolidar. Abajo están las respuestas de cada participante.</p>
      )}
      {rows.length > 0 && (
      <section className="grid gap-4 md:grid-cols-2" aria-label="Resumen gráfico">
        <figure className="rounded-xl border bg-card p-4">
          <figcaption className="font-black text-navy">Estados de las preguntas</figcaption>
          <div className="h-56"><ResponsiveContainer><PieChart>
            <Pie data={donut} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} label={({ value }) => value}>
              {donut.map((d) => <Cell key={d.key} fill={STATE_COLORS[d.key]} stroke="#0a0a0b" />)}
            </Pie><Tooltip {...TIP} /><Legend />
          </PieChart></ResponsiveContainer></div>
          <p className="sr-only">{donut.map((d) => `${d.name}: ${d.value}`).join(", ")}</p>
        </figure>
        <figure className="rounded-xl border bg-card p-4">
          <figcaption className="font-black text-navy">Etiquetas por participante</figcaption>
          <div className="h-56"><ResponsiveContainer><BarChart data={bars}>
            <XAxis dataKey="name" tick={TICK} stroke="#3f3f46" /><YAxis allowDecimals={false} tick={TICK} stroke="#3f3f46" /><Tooltip {...TIP} /><Legend />
            {(Object.keys(TAGS) as Tag[]).map((t) => <Bar key={t} dataKey={t} name={`[${t}] ${TAGS[t].label}`} stackId="a" fill={TAG_COLORS[t]} />)}
          </BarChart></ResponsiveContainer></div>
          <p className="sr-only">{bars.map((b) => `${b.name}: ${(Object.keys(TAGS) as Tag[]).map((t) => `${t} ${b[t as keyof typeof b]}`).join(", ")}`).join("; ")}</p>
        </figure>
      </section>
      )}

      {props.coherence.length > 0 && (
        <section className="rounded-xl border border-orange/40 bg-card p-4">
          <h2 className="font-black text-navy">Coherencia comunicado ↔ respuestas</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {props.coherence.map((c, i) => <li key={i}><strong>Comunicado:</strong> “{c.press_release_quote}” · <strong>{c.who}:</strong> “{c.answer_quote}” — {c.note}</li>)}
          </ul>
        </section>
      )}

      {rows.length > 0 && (
      <section aria-labelledby="mx" className="space-y-3">
        <h2 id="mx" className="text-xl font-black text-navy">Matriz: pregunta × participantes</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros">
          {(["all", ...Object.keys(CONSOLIDATION_STATES), "stars"] as const).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"} aria-pressed={filter === f} onClick={() => setFilter(f as typeof filter)}>
              {f === "all" ? `Todas (${rows.length})` : f === "stars" ? "⭐ Con estrellas" : `${CONSOLIDATION_STATES[f as ConsolidationState].icon} ${CONSOLIDATION_STATES[f as ConsolidationState].label} (${rows.filter((r) => r.status === f).length})`}
            </Button>
          ))}
          {sections.length > 1 && (
            <select aria-label="Sección" className="h-7 rounded-lg border px-2 text-sm" value={section} onChange={(e) => setSection(e.target.value)}>
              <option value="all">Todas las secciones</option>{sections.map((s) => <option key={s}>{s}</option>)}
            </select>
          )}
        </div>
        {props.canStar && <p className="text-sm">Marca con ⭐ los 2 o 3 puntos que quieres discutir en la reunión.</p>}
        <ul className="space-y-3">
          {shown.map((r, i) => <MatrixCard key={r.id} n={rows.indexOf(r) + 1 || i + 1} row={r} {...props} />)}
        </ul>
      </section>
      )}

      {props.blocks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-black text-navy">Bloques</h2>
          {scorecard && <ScorecardSummary block={scorecard} />}
          {props.blocks.map((b) => (
            <details key={b.id} className="rounded-xl border bg-card p-4" open={rows.length === 0}>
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

      <section className="rounded-xl border bg-card p-4">
        <h2 className="font-black text-navy">Tareas de la fase ({props.tasks.length})</h2>
        <ul className="mt-2 space-y-1 text-sm">
          {props.tasks.map((t) => <li key={t.id}>{t.status === "done" || t.status === "verified" ? "✔" : "○"} {t.title} — {t.who} · {t.due ?? "sin fecha"}</li>)}
        </ul>
      </section>

      {props.gate.length > 0 && <Gate {...props} />}
    </div>
  );
}

function MatrixCard({ row, n, ventureId, phase, round, canStar }: { row: MatrixRow; n: number; ventureId: string; phase: number; round: number; canStar: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <li className="rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-blue">{row.section}</p>
          <p className="font-extrabold text-navy">{n}. {row.prompt}</p>
        </div>
        <div className="flex items-center gap-2">
          <StateChip state={row.status} />
          {row.difference_kind && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">{row.difference_kind === "dato" ? "Dato a averiguar" : "Decisión"}</span>}
          {canStar ? (
            <button aria-pressed={row.myStar} aria-label={row.myStar ? "Quitar estrella" : "Marcar con estrella"} disabled={pending}
              onClick={() => start(async () => { const r = await toggleStar(ventureId, phase, round, row.id, !row.myStar); setErr(r.ok ? null : r.error); router.refresh(); })}
              className={cn("rounded-full border px-2 py-0.5 text-sm font-bold", row.myStar ? "border-gold/50 bg-gold/15 text-gold" : "bg-card")}>
              {row.myStar ? "★" : "☆"} {row.stars}
            </button>
          ) : row.stars > 0 && <span className="text-sm font-bold">★ {row.stars}</span>}
        </div>
      </div>
      {err && <p className="text-sm font-semibold text-red">⚠ {err}</p>}
      <div className="mt-3 grid gap-2 md:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
        {row.answers.map((a) => (
          <div key={a.name} className="rounded-lg bg-muted p-3 text-sm">
            <p className="flex items-center justify-between gap-2 font-bold"><span>{a.name}</span><TagChip tag={a.tag} /></p>
            <p className="mt-1 whitespace-pre-wrap">{a.body || <em>(sin respuesta)</em>}</p>
            {a.evidence && <p className="mt-1 text-xs"><strong>Fuente:</strong> {a.evidence}</p>}
            {a.pending && <p className="text-xs"><strong>Pendiente:</strong> {a.pending}</p>}
            <MethodChips methods={a.methods} />
          </div>
        ))}
      </div>
      {(row.agreement || row.candidate) && (
        <p className="mt-2 text-sm"><strong>{row.agreement ? "Acuerdo:" : "Acuerdo candidato (propuesta):"}</strong> {row.agreement ?? row.candidate}</p>
      )}
    </li>
  );
}

function ScorecardSummary({ block }: { block: { responses: { name: string; data: Record<string, unknown> }[] } }) {
  const criteria = new Map<string, Record<string, string>>();
  for (const r of block.responses) {
    for (const row of ((r.data.rows as Record<string, string>[]) ?? [])) {
      if (!row.criterion) continue;
      criteria.set(row.criterion, { ...(criteria.get(row.criterion) ?? {}), [r.name]: row.score || "—" });
    }
  }
  const names = block.responses.map((r) => r.name);
  return (
    <div className="overflow-x-auto rounded-xl border bg-card p-4">
      <h3 className="font-black text-navy">Scorecard consolidado</h3>
      <p className="text-xs text-muted-foreground">Se resaltan las diferencias de 2 puntos o más. Claude no puntúa.</p>
      <table className="mt-2 w-full text-left text-sm">
        <thead><tr><th className="p-1">Criterio</th>{names.map((n) => <th key={n} className="p-1">{n}</th>)}<th className="p-1">Diferencia</th></tr></thead>
        <tbody>
          {[...criteria.entries()].map(([c, scores]) => {
            const nums = Object.values(scores).map(Number).filter((x) => !Number.isNaN(x));
            const diff = nums.length > 1 ? Math.max(...nums) - Math.min(...nums) : 0;
            return (
              <tr key={c} className={cn("border-t", diff >= 2 && "bg-orange/15 font-bold")}>
                <td className="p-1">{c}</td>{names.map((n) => <td key={n} className="p-1">{scores[n] ?? "—"}</td>)}
                <td className="p-1">{diff >= 2 ? `⚠ ${diff}` : diff}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Gate({ ventureId, phase, currentRound, gate, canVote }: { ventureId: string; phase: number; currentRound: number; gate: { id: string; text: string; votes: { name: string; accepted: boolean; comment: string }[]; mine: { accepted: boolean; comment: string } | null }[]; canVote: boolean }) {
  return (
    <section id="puerta" className="space-y-3 rounded-xl border border-gold/40 bg-card p-4" aria-labelledby="gate-title">
      <h2 id="gate-title" className="text-xl font-black text-navy">Puerta de la fase</h2>
      <p className="text-sm">Marca cada acuerdo que aceptas. Si no estás de acuerdo, escribe qué falta. La fase se cierra cuando todos marcan todo.</p>
      <ul className="space-y-3">{gate.map((g) => <GateItem key={g.id} ventureId={ventureId} phase={phase} round={currentRound} g={g} canVote={canVote} />)}</ul>
    </section>
  );
}

function GateItem({ ventureId, phase, round, g, canVote }: { ventureId: string; phase: number; round: number; g: { id: string; text: string; votes: { name: string; accepted: boolean; comment: string }[]; mine: { accepted: boolean; comment: string } | null }; canVote: boolean }) {
  const router = useRouter();
  const [comment, setComment] = useState(g.mine?.comment ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cast = (accepted: boolean) => start(async () => { const r = await vote(ventureId, phase, round, g.id, accepted, comment); setErr(r.ok ? null : r.error); router.refresh(); });
  return (
    <li className="rounded-lg border p-3">
      <p className="font-semibold">{g.mine?.accepted ? "☑" : "☐"} {g.text}</p>
      <p className="mt-1 text-xs">{g.votes.length ? g.votes.map((v) => `${v.name}: ${v.accepted ? "☑ acepta" : `☐ falta (${v.comment})`}`).join(" · ") : "Sin votos aún"}</p>
      {canVote && (
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <Button size="sm" variant={g.mine?.accepted ? "default" : "outline"} disabled={pending} onClick={() => cast(true)}>☑ Acepto</Button>
          <Input aria-label={`Qué falta en: ${g.text}`} placeholder="Si no aceptas: ¿qué falta?" value={comment} onChange={(e) => setComment(e.target.value)} />
          <Button size="sm" variant="outline" disabled={pending} onClick={() => cast(false)}>☐ No acepto aún</Button>
        </div>
      )}
      {err && <p className="text-sm font-semibold text-red">⚠ {err}</p>}
    </li>
  );
}
