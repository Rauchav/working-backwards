"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PHASES } from "@/method/blueprint";
import { suggestPhaseDates, validateSchedule, type ScheduleRow } from "@/lib/schedule";
import { saveSchedule, saveSettings } from "../actions";

type P = { phase_number: number; opens_at: string | null; due_at: string | null; meeting_at: string | null; status: string };

// <input type="datetime-local"> works in local time; convert to/from ISO in the browser.
const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const toIso = (local: string) => (local ? new Date(local).toISOString() : "");

export function ScheduleForm({ ventureId, canEdit, phases, brief, video, minCommitted, current }: {
  ventureId: string; canEdit: boolean; phases: P[]; brief: { start?: string; weeks?: string }; video: string; minCommitted: number; current: number | null;
}) {
  const router = useRouter();
  const [rows, setRows] = useState(() =>
    PHASES.map((s) => {
      const p = phases.find((x) => x.phase_number === s.number);
      return { phase_number: s.number, opens_at: p?.opens_at ?? "", due_at: toLocal(p?.due_at ?? null), meeting_at: toLocal(p?.meeting_at ?? null), closed: p?.status === "closed" };
    }).filter((r) => !r.closed),
  );
  const [link, setLink] = useState(video);
  const [min, setMin] = useState(minCommitted);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const iso = (): ScheduleRow[] => rows.map((r) => ({ phase_number: r.phase_number, opens_at: r.opens_at, due_at: toIso(r.due_at), meeting_at: toIso(r.meeting_at) }));
  const errors = validateSchedule(iso(), current);

  function suggest() {
    const startDate = brief.start && Date.parse(brief.start) > Date.now() ? new Date(`${brief.start}T09:00`) : new Date();
    const s = suggestPhaseDates(startDate, Math.max(3, (Number(brief.weeks) || 1) * 7 - 2));
    setRows(rows.map((r) => (r.phase_number === current ? { ...r, due_at: toLocal(s.due_at), meeting_at: toLocal(s.meeting_at) } : r)));
  }

  function save() {
    start(async () => {
      setMsg(null);
      const a = await saveSettings(ventureId, link.trim(), min);
      if (!a.ok) return setMsg({ ok: false, text: a.error });
      const b = await saveSchedule(ventureId, iso(), current);
      setMsg(b.ok ? { ok: true, text: "Calendario guardado. Se avisó al equipo." } : { ok: false, text: b.error });
      router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {canEdit && current !== null && <Button variant="outline" onClick={suggest}>Sugerir fechas para {current === 0 ? "la Preparación" : `la Fase ${current}`}</Button>}
      <div className="space-y-3">
        {rows.map((r, i) => (
          <fieldset key={r.phase_number} disabled={!canEdit} className="rounded-xl border bg-card p-4">
            <legend className="px-1 font-extrabold text-navy">{PHASES[r.phase_number].title}{r.phase_number === current ? " · obligatoria ahora" : " (opcional: se define al cerrar la reunión anterior)"}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["due_at", "meeting_at"] as const).map((k) => (
                <div key={k} className="space-y-1">
                  <Label htmlFor={`${k}-${i}`}>{k === "due_at" ? "Fecha límite de entrega" : "Reunión"}</Label>
                  <Input id={`${k}-${i}`} type="datetime-local" value={r[k]} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
                </div>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <fieldset disabled={!canEdit} className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="video">Enlace de videollamada</Label>
          <Input id="video" type="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="min">Mínimo de participantes comprometidos para abrir</Label>
          <Input id="min" type="number" min={1} value={min} onChange={(e) => setMin(Number(e.target.value))} />
        </div>
      </fieldset>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc rounded-lg bg-orange/10 p-3 pl-8 text-sm font-semibold">
          {errors.map((e) => <li key={e}>⚠ {e}</li>)}
        </ul>
      )}
      {canEdit ? (
        <Button variant="gold" size="xl" disabled={pending || errors.length > 0} onClick={save}>{pending ? "Guardando…" : "Guardar calendario"}</Button>
      ) : (
        <p className="text-sm">Solo el Consolidador puede editar el calendario.</p>
      )}
      {msg && <p role="status" className={msg.ok ? "font-semibold text-green" : "font-semibold text-red"}>{msg.ok ? "✔" : "⚠"} {msg.text}</p>}
    </div>
  );
}
