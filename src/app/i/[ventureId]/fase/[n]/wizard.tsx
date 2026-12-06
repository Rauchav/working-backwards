"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { BlockEditor } from "@/components/block-editor";
import { TagChip } from "@/components/tag-chip";
import { METHODS, METHOD_KEYS, TAGS, type BlockType, type Method, type Tag } from "@/method/blueprint";
import { validateAnswer, validateBlock, type BlockData } from "@/lib/validation";
import { cn } from "@/lib/utils";
import { saveAnswer, saveBlock, submitPhase } from "./actions";
import { fillWithSample } from "./sample-action";

export type WizardQuestion = {
  id: string; section: string; code: string | null; prompt: string; why: string; good_example: string; bad_example: string;
  /** validation rounds: what the related tasks found */
  results?: { title: string; status: string; result_summary: string | null; evidence: string | null }[];
};
export type WizardAnswer = { body: string; tag: Tag | null; evidence: string; pending_data: string; methods: Method[] };
export type WizardBlock = { id: string; block_type: string; title: string; instructions: string; config: Record<string, unknown>; data: BlockData | null };

type Step = { kind: "intro" } | { kind: "block"; block: WizardBlock } | { kind: "q"; q: WizardQuestion; i: number } | { kind: "summary" };

export function Wizard(props: {
  ventureId: string; ideaName: string; phase: number; round: number; questions: WizardQuestion[];
  initialAnswers: Record<string, WizardAnswer>; blocks: WizardBlock[]; agreements: { pressV1: string[]; gate: string[]; agreements: { question: string; agreement: string }[] };
  submitted: boolean; isTest: boolean;
}) {
  const { ventureId, phase, round, questions, blocks } = props;
  const router = useRouter();
  const steps: Step[] = useMemo(() => [
    { kind: "intro" },
    ...blocks.map((block) => ({ kind: "block" as const, block })),
    ...questions.map((q, i) => ({ kind: "q" as const, q, i })),
    { kind: "summary" },
  ], [blocks, questions]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState(props.initialAnswers);
  const [blockData, setBlockData] = useState<Record<string, BlockData>>(Object.fromEntries(blocks.map((b) => [b.id, b.data ?? {}])));
  const [save, setSave] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const persist = useCallback((key: string, fn: () => Promise<{ ok: boolean; error?: string }>) => {
    clearTimeout(timers.current[key]);
    setSave("saving");
    timers.current[key] = setTimeout(async () => {
      const r = await fn();
      setSave(r.ok ? "saved" : "error");
      setSaveError(r.ok ? null : r.error ?? null);
    }, 700);
  }, []);
  // flush pending saves when leaving the page
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (save === "saving") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  const setAnswer = (qid: string, patch: Partial<WizardAnswer>) => {
    const next = { ...answers[qid], ...patch };
    setAnswers((a) => ({ ...a, [qid]: next }));
    persist(qid, () => saveAnswer(ventureId, phase, round, qid, next));
  };
  const setBlock = (bid: string, data: BlockData) => {
    setBlockData((d) => ({ ...d, [bid]: data }));
    persist(bid, () => saveBlock(ventureId, phase, round, bid, data));
  };

  const checks = questions.map((q) => ({ q, c: validateAnswer(answers[q.id]) }));
  const blockChecks = blocks.map((b) => ({ b, c: validateBlock(b.block_type as BlockType, blockData[b.id], b.config) }));
  const errorCount = checks.reduce((n, x) => n + x.c.errors.length, 0) + blockChecks.reduce((n, x) => n + x.c.errors.length, 0);
  const answered = questions.filter((q) => answers[q.id].body.trim() && answers[q.id].tag).length;

  if (props.submitted) {
    return (
      <section className="rounded-2xl border border-green/40 bg-card p-6">
        <h2 className="text-xl font-black text-navy">✔ Enviaste tus respuestas</h2>
        <p className="mt-2">Ya no puedes editarlas (el Consolidador puede reabrirlas con un motivo). No las comentes con nadie hasta la reunión.</p>
        <Link href={`/i/${ventureId}`} className={cn(buttonVariants({ variant: "gold", size: "xl" }), "mt-4")}>Volver al mapa</Link>
      </section>
    );
  }

  const step = steps[idx];
  const go = (d: number) => { setIdx((i) => Math.min(Math.max(i + d, 0), steps.length - 1)); window.scrollTo({ top: 0 }); };

  return (
    <div className="space-y-5">
      <div className="sticky top-0 z-10 -mx-4 bg-background/95 px-4 py-2 backdrop-blur">
        <div className="flex items-center justify-between text-xs font-bold">
          <span>{answered}/{questions.length} respondidas · paso {idx + 1} de {steps.length}</span>
          <span role="status" aria-live="polite" className={save === "error" ? "text-red" : "text-muted-foreground"}>
            {save === "saving" ? "Guardando…" : save === "saved" ? "✔ Guardado" : save === "error" ? `⚠ No se guardó${saveError ? `: ${saveError}` : ""}` : ""}
          </span>
        </div>
        <Progress value={((idx + 1) / steps.length) * 100} className="mt-1" aria-label="Progreso de la fase" />
      </div>

      {step.kind === "intro" && (
        <section className="space-y-4">
          {phase > 0 && (
            <div className="rounded-xl border bg-card p-4">
              <h2 className="text-lg font-black text-navy">1. Acuerdos de la fase anterior</h2>
              {props.agreements.pressV1.length > 0 && (
                <div className="mt-2 rounded-lg bg-muted p-3 text-sm">
                  <p className="font-bold">Comunicado consolidado v1 (punto de partida para tu comunicado revisado)</p>
                  {props.agreements.pressV1.map((t, i) => <p key={i} className="mt-1 whitespace-pre-wrap">{t}</p>)}
                </div>
              )}
              {props.agreements.gate.length === 0 && props.agreements.agreements.length === 0 && <p className="text-sm">No hay acuerdos registrados.</p>}
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {props.agreements.gate.map((g) => <li key={g}>☑ {g}</li>)}
                {props.agreements.agreements.map((a) => <li key={a.question}><strong>{a.question}</strong> → {a.agreement}</li>)}
              </ul>
            </div>
          )}
          <div className="rounded-xl border bg-card p-4 text-sm">
            <h2 className="text-lg font-black text-navy">Antes de empezar</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Responde solo, sin comentar tus respuestas con nadie hasta la reunión.</li>
              <li>Responde todo. “No sé” es válido si lo etiquetas [P] y escribes el dato pendiente.</li>
              <li>No inventes cifras: unidad, moneda y período. Lo del modelo financiero es [H].</li>
              <li>Todo se guarda solo. Puedes salir y volver.</li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">{(Object.keys(TAGS) as Tag[]).map((t) => <TagChip key={t} tag={t} long />)}</div>
          </div>
          {props.isTest && (
            <Button variant="outline" disabled={pending} onClick={() => start(async () => { await fillWithSample(ventureId, phase); location.reload(); })}>
              Rellenar con respuestas de ejemplo (solo ideas de prueba)
            </Button>
          )}
        </section>
      )}

      {step.kind === "block" && (
        <section className="space-y-3">
          <h2 className="text-xl font-black text-navy">{step.block.title}</h2>
          <p className="whitespace-pre-line text-sm">{step.block.instructions}</p>
          <BlockEditor type={step.block.block_type as BlockType} config={step.block.config} data={blockData[step.block.id]} onChange={(d) => setBlock(step.block.id, d)} />
          <Alerts check={validateBlock(step.block.block_type as BlockType, blockData[step.block.id], step.block.config)} />
        </section>
      )}

      {step.kind === "q" && <QuestionScreen key={step.q.id} q={step.q} n={step.i + 1} total={questions.length} a={answers[step.q.id]} onChange={(p) => setAnswer(step.q.id, p)} />}

      {step.kind === "summary" && (
        <section className="space-y-4">
          <h2 className="text-xl font-black text-navy">Resumen</h2>
          <p className="text-sm">{errorCount ? `Hay ${errorCount} alerta(s) que debes corregir antes de enviar.` : "Todo listo para enviar."} Pulsa una fila para ir a corregirla.</p>
          <ul className="space-y-2">
            {blockChecks.map(({ b, c }) => (
              <SummaryRow key={b.id} title={b.title} check={c} onClick={() => setIdx(steps.findIndex((s) => s.kind === "block" && s.block.id === b.id))} />
            ))}
            {checks.map(({ q, c }, i) => (
              <SummaryRow key={q.id} title={`${i + 1}. ${q.prompt}`} tag={answers[q.id].tag} check={c} onClick={() => setIdx(steps.findIndex((s) => s.kind === "q" && s.q.id === q.id))} />
            ))}
          </ul>
          {!confirm ? (
            <Button variant="gold" size="xl" disabled={errorCount > 0 || save === "saving"} onClick={() => setConfirm(true)}>Enviar mis respuestas</Button>
          ) : (
            <div className="space-y-3 rounded-xl border border-gold/40 bg-card p-4" role="alertdialog" aria-labelledby="confirm-title">
              <p id="confirm-title" className="font-extrabold text-navy">¿Enviar ahora? Después no podrás editar.</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="gold" size="lg" disabled={pending} onClick={() => start(async () => {
                  setSubmitError(null);
                  const r = await submitPhase(ventureId, phase);
                  if (!r.ok) setSubmitError(r.error); else router.refresh();
                })}>{pending ? "Enviando…" : "Sí, enviar"}</Button>
                <Button variant="ghost" onClick={() => setConfirm(false)}>Seguir revisando</Button>
              </div>
            </div>
          )}
          {submitError && <p role="alert" className="font-semibold text-red">⚠ {submitError}</p>}
        </section>
      )}

      <div className="flex justify-between gap-3">
        <Button variant="outline" size="lg" disabled={idx === 0} onClick={() => go(-1)}>← Anterior</Button>
        {idx < steps.length - 1 && <Button variant="gold" size="lg" onClick={() => go(1)}>{idx === 0 ? "Empezar" : "Siguiente →"}</Button>}
      </div>
    </div>
  );
}

function QuestionScreen({ q, n, total, a, onChange }: { q: WizardQuestion; n: number; total: number; a: WizardAnswer; onChange: (p: Partial<WizardAnswer>) => void }) {
  const check = validateAnswer(a);
  const [touched, setTouched] = useState(!!a.body);
  return (
    <section className="space-y-4" aria-labelledby={`q-${q.id}`}>
      <p className="text-xs font-bold uppercase text-blue">{q.section} · Pregunta {n} de {total}</p>
      <h2 id={`q-${q.id}`} className="text-xl font-black text-navy">{q.prompt}</h2>
      {!!q.results?.length && (
        <div className="rounded-lg border border-blue/40 bg-blue/10 p-3 text-sm">
          <p className="font-bold">Resultado de las tareas de validación</p>
          <ul className="mt-1 space-y-1">
            {q.results.map((t, i) => (
              <li key={i}><strong>{t.title}</strong> ({t.status === "done" || t.status === "verified" ? "hecha" : "sin cerrar"}): {t.result_summary || "sin resultado aún"}
                {t.evidence && (t.evidence.startsWith("http") ? <> · <a className="font-bold text-blue underline" href={t.evidence} target="_blank" rel="noreferrer">evidencia</a></> : ` · ${t.evidence}`)}</li>
            ))}
          </ul>
        </div>
      )}
      {q.why && (
        <details className="rounded-lg bg-muted p-3 text-sm" open>
          <summary className="cursor-pointer font-bold">¿Por qué importa?</summary>
          <p className="mt-1">{q.why}</p>
          {q.good_example && <p className="mt-2"><strong className="text-green">✔ Bien:</strong> {q.good_example}</p>}
          {q.bad_example && <p><strong className="text-red">✖ Mal:</strong> {q.bad_example}</p>}
        </details>
      )}
      <div className="space-y-1">
        <Label htmlFor="body">Tu respuesta</Label>
        <Textarea id="body" rows={5} value={a.body} onChange={(e) => { setTouched(true); onChange({ body: e.target.value }); }} />
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Tipo de respuesta</legend>
        <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {(Object.keys(TAGS) as Tag[]).map((t) => (
            <button key={t} type="button" aria-pressed={a.tag === t} onClick={() => { setTouched(true); onChange({ tag: t }); }}
              className={cn("rounded-xl border p-2 text-left text-sm font-extrabold transition", a.tag === t ? `${TAGS[t].className} border-navy` : "border-border bg-card hover:border-blue")}>
              {TAGS[t].short} {TAGS[t].label}
            </button>
          ))}
        </div>
        {a.tag && <p className="mt-2 text-sm text-muted-foreground">{TAGS[a.tag].help}</p>}
      </fieldset>
      <div className="space-y-1">
        <Label htmlFor="evidence">Evidencia o fuente {a.tag === "C" && <span className="text-red">(obligatoria)</span>}</Label>
        <Input id="evidence" value={a.evidence} onChange={(e) => onChange({ evidence: e.target.value })} placeholder="Enlace, documento, entrevista, dato oficial…" />
      </div>
      <div className="space-y-1">
        <Label htmlFor="pending">Dato pendiente {(a.tag === "H" || a.tag === "P") && <span className="text-red">(obligatorio)</span>}</Label>
        <Input id="pending" value={a.pending_data} onChange={(e) => onChange({ pending_data: e.target.value })} placeholder="Qué hay que averiguar o validar" />
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">
          Medio sugerido para obtener la evidencia {(a.tag === "H" || a.tag === "P") && <span className="text-red">(obligatorio)</span>}
        </legend>
        <p className="text-xs text-muted-foreground">Puedes elegir más de uno. Sirve para agrupar en el plan de evidencias todas las encuestas, entrevistas, research con IA, etc.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {METHOD_KEYS.map((m) => {
            const on = a.methods.includes(m);
            return (
              <button key={m} type="button" aria-pressed={on} title={METHODS[m].help}
                onClick={() => { setTouched(true); onChange({ methods: on ? a.methods.filter((x) => x !== m) : [...a.methods, m] }); }}
                className={cn("rounded-full border px-3 py-1 text-sm transition", on ? "border-blue/50 bg-blue/15 font-semibold text-blue" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
                {on ? "✓ " : ""}{METHODS[m].label}
              </button>
            );
          })}
        </div>
      </fieldset>
      {touched && <Alerts check={check} />}
    </section>
  );
}

function Alerts({ check }: { check: { errors: string[]; warnings: string[] } }) {
  if (!check.errors.length && !check.warnings.length) return null;
  return (
    <ul className="space-y-1 text-sm font-semibold" role="alert">
      {check.errors.map((e) => <li key={e} className="text-red">✖ {e}</li>)}
      {check.warnings.map((w) => <li key={w} className="text-navy">⚠ {w}</li>)}
    </ul>
  );
}

function SummaryRow({ title, tag, check, onClick }: { title: string; tag?: Tag | null; check: { errors: string[]; warnings: string[] }; onClick: () => void }) {
  const ok = !check.errors.length;
  return (
    <li>
      <button onClick={onClick} className={cn("w-full rounded-lg border bg-card p-3 text-left", ok ? "border-border" : "border-red")}>
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold">{title}</span>
          <span className="shrink-0 text-sm font-bold">{tag ? <TagChip tag={tag} /> : null} {ok ? "✔" : "✖"}</span>
        </div>
        {check.errors.map((e) => <p key={e} className="text-xs font-semibold text-red">✖ {e}</p>)}
        {check.warnings.map((w) => <p key={w} className="text-xs">⚠ {w}</p>)}
      </button>
    </li>
  );
}
