"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { COMMITMENTS, METHOD_SLIDES, PHASES, QUIZ, ROLES, TAGS, type Role } from "@/method/blueprint";
import { cn } from "@/lib/utils";
import type { Member } from "@/lib/venture";
import * as A from "../actions";

const STEPS = ["Tus datos", "Tu rol", "El método", "Tus tareas", "Tu calendario", "Compromiso"];

type Props = {
  ventureId: string;
  ideaName: string;
  me: Member & { full_name: string; email: string; whatsapp: string; city: string; timezone: string };
  occupied: { role: string; full_name: string | null }[];
  calendar: { title: string; opens: string; due: string; meeting: string; set: boolean }[];
  videoLink: string | null;
};

export function Onboarding({ ventureId, ideaName, me, occupied, calendar, videoLink }: Props) {
  const router = useRouter();
  const [step, setStepState] = useState(Math.min(Math.max(me.onboarding_step, 1), 6));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const committed = !!me.committed_at;

  const run = (fn: () => Promise<A.ActionResult>, next?: number) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error);
      if (next) setStepState(next);
      router.refresh();
    });
  const go = (n: number) => { setError(null); setStepState(n); };

  if (committed) {
    return (
      <section className="rounded-2xl border border-green/40 bg-card p-6 text-center">
        <p className="text-4xl" aria-hidden>✔</p>
        <h1 className="mt-2 text-2xl font-black text-navy">¡Compromiso registrado!</h1>
        <p className="mt-2">Firmaste el {new Date(me.committed_at!).toLocaleString("es")} como {me.commitment_name}.</p>
        {me.status === "pending" && <p className="mt-2 font-semibold">Tu ingreso sigue pendiente: el Consolidador debe aprobarte.</p>}
        <Link href={`/i/${ventureId}`} className={cn(buttonVariants({ variant: "gold", size: "xl" }), "mt-4")}>Ir al mapa del viaje</Link>
      </section>
    );
  }

  return (
    <section aria-labelledby="ob-title" className="mx-auto max-w-2xl space-y-5">
      <div>
        <p className="text-sm font-bold text-blue">Bienvenida a {ideaName} · Paso {step} de 6: {STEPS[step - 1]}</p>
        <Progress value={(step / 6) * 100} className="mt-2" aria-label={`Paso ${step} de 6`} />
      </div>
      <h1 id="ob-title" className="text-2xl font-black text-navy">{STEPS[step - 1]}</h1>

      {step === 1 && <ProfileStep me={me} pending={pending} onSave={(d) => run(() => A.saveProfile(ventureId, d), 2)} />}

      {step === 2 && (
        <div className="space-y-4">
          <p>Elige tu rol. <strong>Todos responden las preguntas</strong>; el Consolidador y el Facilitador suman tareas de coordinación.</p>
          {(Object.keys(ROLES) as Role[]).map((r) => {
            const spec = ROLES[r];
            const taken = spec.unique && occupied.find((o) => o.role === r);
            const mine = me.role === r;
            return (
              <div key={r} className={cn("rounded-xl border bg-card p-4", mine ? "border-gold" : "border-border")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-navy">{spec.label}{mine && " · tu rol"}</h2>
                  {taken && !mine && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold">Ocupado por {taken.full_name ?? "otra persona"}</span>}
                </div>
                <p className="mt-2 text-sm font-bold">Qué haces</p>
                <ul className="list-disc pl-5 text-sm">{spec.does.map((d) => <li key={d}>{d}</li>)}</ul>
                <p className="mt-2 text-sm font-bold">Qué no haces</p>
                <ul className="list-disc pl-5 text-sm">{spec.doesNot.map((d) => <li key={d}>{d}</li>)}</ul>
                {!taken || mine ? (
                  <Button className="mt-3" variant={mine ? "outline" : "default"} disabled={pending} onClick={() => run(() => A.chooseRole(ventureId, r), 3)}>
                    {mine ? "Continuar con este rol" : `Elegir ${spec.label}`}
                  </Button>
                ) : (
                  <RoleChangeRequest onSend={(t) => run(() => A.requestRoleChange(ventureId, `Quiero ser ${spec.label}: ${t}`))} pending={pending} sent={!!me.role_change_request} />
                )}
              </div>
            );
          })}
        </div>
      )}

      {step === 3 && <MethodStep pending={pending} passed={!!me.quiz_passed_at} onPass={() => run(() => A.passQuiz(ventureId), 4)} onBack={() => go(2)} />}

      {step === 4 && (
        <div className="space-y-4">
          <p>Esto es lo que te toca en cada fase como <strong>{me.role ? ROLES[me.role].label : "participante"}</strong>:</p>
          <ol className="space-y-3">
            {PHASES.map((p) => (
              <li key={p.number} className="rounded-xl border bg-card p-4">
                <p className="font-extrabold text-navy">{p.title}</p>
                <ul className="mt-1 list-disc pl-5 text-sm">
                  {tasksFor(me.role, p.number).map((t) => <li key={t}>{t}</li>)}
                </ul>
              </li>
            ))}
          </ol>
          <Nav onBack={() => go(3)} onNext={() => run(() => A.setStep(ventureId, 5), 5)} pending={pending} />
        </div>
      )}

      {step === 5 && <CalendarStep ventureId={ventureId} isConsolidator={me.role === "consolidator"} calendar={calendar} videoLink={videoLink} pending={pending} accepted={!!me.calendar_accepted_at}
        onBack={() => go(4)} onAnswer={(ok, c) => run(() => A.answerCalendar(ventureId, ok, c), 6)} />}

      {step === 6 && <CommitStep name={me.full_name} pending={pending} onBack={() => go(5)} onCommit={(checks, name) => run(() => A.commit(ventureId, checks, name))} />}

      {error && <p role="alert" className="rounded-lg bg-red/10 p-3 font-semibold text-red">⚠ {error}</p>}
    </section>
  );
}

function Nav({ onBack, onNext, pending, nextLabel = "Continuar" }: { onBack?: () => void; onNext: () => void; pending: boolean; nextLabel?: string }) {
  return (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
      {onBack ? <Button variant="outline" size="lg" onClick={onBack}>← Atrás</Button> : <span />}
      <Button variant="gold" size="xl" disabled={pending} onClick={onNext}>{pending ? "Guardando…" : nextLabel}</Button>
    </div>
  );
}

function ProfileStep({ me, pending, onSave }: { me: Props["me"]; pending: boolean; onSave: (d: Record<string, string>) => void }) {
  const [d, setD] = useState({ full_name: me.full_name, email: me.email, whatsapp: me.whatsapp, city: me.city, timezone: me.timezone });
  useEffect(() => {
    if (!d.timezone) setD((x) => ({ ...x, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
  }, [d.timezone]);
  const f = (k: keyof typeof d, label: string, type = "text", auto?: string) => (
    <div className="space-y-1">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} type={type} autoComplete={auto} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} required />
    </div>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(d); }}>
      {f("full_name", "Nombre completo", "text", "name")}
      {f("email", "Correo", "email", "email")}
      {f("whatsapp", "WhatsApp (con código de país)", "tel", "tel")}
      {f("city", "Ciudad", "text", "address-level2")}
      {f("timezone", "Zona horaria")}
      <Button type="submit" variant="gold" size="xl" disabled={pending}>{pending ? "Guardando…" : "Guardar y continuar"}</Button>
    </form>
  );
}

function RoleChangeRequest({ onSend, pending, sent }: { onSend: (t: string) => void; pending: boolean; sent: boolean }) {
  const [t, setT] = useState("");
  if (sent) return <p className="mt-3 text-sm font-semibold">Pedido de cambio enviado al Consolidador.</p>;
  return (
    <div className="mt-3 space-y-2">
      <Label htmlFor="role-req" className="text-sm">¿Quieres este rol? Pide un cambio (el Consolidador puede reasignar):</Label>
      <Input id="role-req" value={t} onChange={(e) => setT(e.target.value)} placeholder="Motivo" />
      <Button variant="outline" disabled={pending || !t.trim()} onClick={() => onSend(t)}>Pedir cambio</Button>
    </div>
  );
}

function MethodStep({ pending, passed, onPass, onBack }: { pending: boolean; passed: boolean; onPass: () => void; onBack: () => void }) {
  const [slide, setSlide] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(QUIZ.map(() => null));
  const [checked, setChecked] = useState(false);
  const inQuiz = slide >= METHOD_SLIDES.length;
  const allRight = answers.every((a, i) => a === QUIZ[i].answer);

  if (!inQuiz) {
    const s = METHOD_SLIDES[slide];
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border bg-card p-6">
          <p className="text-sm font-bold text-blue">Presentación {slide + 1} de {METHOD_SLIDES.length}</p>
          <h2 className="mt-1 text-xl font-black text-navy">{s.title}</h2>
          <p className="mt-2">{s.body}</p>
          {slide === 3 && (
            <ul className="mt-4 space-y-3">
              {Object.entries(TAGS).map(([k, t]) => (
                <li key={k} className="rounded-lg border p-3 text-sm">
                  <span className={cn("rounded px-2 py-0.5 font-extrabold", t.className)}>{t.short} {t.label}</span>
                  <p className="mt-1">{t.help}</p>
                  <p className="mt-1"><strong className="text-green">✔ Bien:</strong> {t.good}</p>
                  <p><strong className="text-red">✖ Mal:</strong> {t.bad}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Nav onBack={slide ? () => setSlide(slide - 1) : onBack} onNext={() => setSlide(slide + 1)} pending={false} />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p>Minitest de 3 preguntas. Puedes repetirlo las veces que quieras.</p>
      {QUIZ.map((q, i) => (
        <fieldset key={q.q} className="rounded-xl border bg-card p-4">
          <legend className="px-1 font-bold text-navy">{i + 1}. {q.q}</legend>
          {q.options.map((o, j) => (
            <label key={o} className="mt-2 flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-muted">
              <input type="radio" name={`q${i}`} checked={answers[i] === j} onChange={() => { setChecked(false); setAnswers(answers.map((a, k) => (k === i ? j : a))); }} className="mt-1" />
              <span>{o}</span>
            </label>
          ))}
          {checked && (
            <p className={cn("mt-2 text-sm font-semibold", answers[i] === q.answer ? "text-green" : "text-red")}>
              {answers[i] === q.answer ? "✔ Correcto. " : "✖ Revisa. "}{q.why}
            </p>
          )}
        </fieldset>
      ))}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="outline" size="lg" onClick={() => setSlide(METHOD_SLIDES.length - 1)}>← Volver a la presentación</Button>
        {checked && allRight ? (
          <Button variant="gold" size="xl" disabled={pending} onClick={onPass}>Continuar</Button>
        ) : (
          <Button variant="gold" size="xl" disabled={answers.some((a) => a === null)} onClick={() => setChecked(true)}>
            {checked ? "Volver a revisar" : "Revisar respuestas"}
          </Button>
        )}
      </div>
      {passed && <p className="text-sm text-muted-foreground">Ya aprobaste el minitest antes.</p>}
    </div>
  );
}

function CalendarStep({ ventureId, isConsolidator, calendar, videoLink, pending, accepted, onBack, onAnswer }: {
  ventureId: string; isConsolidator: boolean; calendar: Props["calendar"]; videoLink: string | null; pending: boolean; accepted: boolean;
  onBack: () => void; onAnswer: (ok: boolean, comment: string) => void;
}) {
  const [comment, setComment] = useState("");
  const anySet = calendar.some((c) => c.set);
  return (
    <div className="space-y-4">
      {isConsolidator && (
        <p className="rounded-lg border border-gold/40 bg-card p-3 text-sm">
          Como Consolidador, tú defines el calendario.{" "}
          <Link className="font-bold text-blue underline" href={`/i/${ventureId}/calendario`}>Definir calendario ahora</Link> y luego vuelve aquí.
        </p>
      )}
      <p className="rounded-lg bg-muted p-3 text-sm">El cronograma es progresivo: solo se fija la fecha límite y la reunión de la fase abierta; las siguientes se acuerdan al cerrar cada reunión y te avisaremos.{!anySet && " El Consolidador aún no definió la primera fecha."}</p>
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted"><tr><th className="p-2">Fase</th><th className="p-2">Entrega</th><th className="p-2">Reunión</th></tr></thead>
          <tbody>
            {calendar.map((c) => (
              <tr key={c.title} className="border-t"><td className="p-2 font-semibold">{c.title}</td><td className="p-2">{c.due}</td><td className="p-2">{c.meeting}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {videoLink && <p className="text-sm">Videollamada: <a className="font-bold text-blue underline" href={videoLink}>{videoLink}</a></p>}
      {accepted && <p className="text-sm font-semibold text-green">✔ Ya aceptaste este calendario.</p>}
      <div className="space-y-2">
        <Label htmlFor="cal-change">¿Necesitas un cambio? Escribe tu comentario (opcional)</Label>
        <Textarea id="cal-change" value={comment} onChange={(e) => setComment(e.target.value)} />
      </div>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="outline" size="lg" onClick={onBack}>← Atrás</Button>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button variant="outline" size="lg" disabled={pending || !comment.trim()} onClick={() => onAnswer(false, comment)}>Pedir cambio y continuar</Button>
          <Button variant="gold" size="xl" disabled={pending} onClick={() => onAnswer(true, "")}>Acepto el cronograma</Button>
        </div>
      </div>
    </div>
  );
}

function CommitStep({ name, pending, onBack, onCommit }: { name: string; pending: boolean; onBack: () => void; onCommit: (c: boolean[], n: string) => void }) {
  const [checks, setChecks] = useState(COMMITMENTS.map(() => false));
  const [typed, setTyped] = useState("");
  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {COMMITMENTS.map((c, i) => (
          <li key={c}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3">
              <input type="checkbox" className="mt-1 size-5 accent-[var(--primary)]" checked={checks[i]} onChange={(e) => setChecks(checks.map((x, j) => (j === i ? e.target.checked : x)))} />
              <span className="font-semibold">{c}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="space-y-1">
        <Label htmlFor="sign">Escribe tu nombre completo: <span className="font-bold">{name}</span></Label>
        <Input id="sign" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </div>
      <Nav onBack={onBack} pending={pending} nextLabel="Me comprometo" onNext={() => onCommit(checks, typed)} />
      <p className="text-xs text-muted-foreground">Se registra la fecha y hora. Sin compromiso no se abre tu primera fase.</p>
    </div>
  );
}

function tasksFor(role: Role | null, phase: number): string[] {
  const all = ["Responder las preguntas solo y antes de la fecha límite.", "Leer la matriz y marcar ⭐ 2 o 3 puntos.", "Votar la puerta en la reunión."];
  if (phase === 0) all[2] = "Asistir a la reunión de Preparación.";
  if (phase === 5) all.splice(1, 2, "Completar el scorecard individual y tu posición GO / AJUSTAR / NO-GO.", "Participar en la reunión final de 2,5 h.");
  if (phase === 1) all.unshift("Escribir tu comunicado de prensa del futuro.");
  if (role === "consolidator") all.push(phase === 5 ? "Registrar la decisión y el plan de 7 días." : "Consolidar con Claude, revisar, publicar la matriz y cerrar la fase.");
  if (role === "facilitator") all.push(phase === 5 ? "Conducir la reunión final." : "Revisar la agenda y conducir la reunión de 90 min en modo reunión.");
  if (role === "partner") all.push("Ejecutar tus tareas y subir la evidencia.");
  return all;
}
