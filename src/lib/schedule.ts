// Progressive schedule: only the open (or next to open) phase needs its deadline and meeting; later phases stay empty
// until each meeting is closed. Rules: deadline ≥48 h before the meeting; a phase opens after the previous meeting.
import { MIN_HOURS_DELIVERY_BEFORE_MEETING } from "@/method/blueprint";

export type ScheduleRow = { phase_number: number; opens_at: string; due_at: string; meeting_at: string };
const H = 3600_000;
const t = (x: string | null | undefined) => (x ? Date.parse(x) : NaN);

/** `required`: the phase that must have deadline and meeting (the current one). Empty rows of other phases are fine. */
export function validateSchedule(rows: ScheduleRow[], required: number | null = null): string[] {
  const errors: string[] = [];
  const sorted = [...rows].sort((a, b) => a.phase_number - b.phase_number);
  sorted.forEach((r, i) => {
    const name = r.phase_number === 0 ? "Preparación" : `Fase ${r.phase_number}`;
    const [o, d, m] = [t(r.opens_at), t(r.due_at), t(r.meeting_at)];
    if (Number.isNaN(d) && Number.isNaN(m) && Number.isNaN(o)) {
      if (r.phase_number === required) errors.push(`${name}: define la fecha límite y la reunión.`);
      return;
    }
    if (Number.isNaN(d) || Number.isNaN(m)) return errors.push(`${name}: completa la fecha límite y la reunión.`);
    if (!Number.isNaN(o) && d <= o) errors.push(`${name}: la fecha límite debe ser posterior a la apertura.`);
    if (m - d < MIN_HOURS_DELIVERY_BEFORE_MEETING * H)
      errors.push(`${name}: la entrega debe ser al menos ${MIN_HOURS_DELIVERY_BEFORE_MEETING} h antes de la reunión.`);
    const prev = sorted[i - 1];
    if (prev && !Number.isNaN(t(prev.meeting_at)) && d <= t(prev.meeting_at))
      errors.push(`${name}: su fecha límite debe ser posterior a la reunión de la fase anterior.`);
  });
  return errors;
}

/** Deadline and meeting of the next phase, set when closing the current one. */
export function validateNextPhase(due: string, meeting: string, now = Date.now()): string[] {
  const [d, m] = [t(due), t(meeting)];
  if (Number.isNaN(d) || Number.isNaN(m)) return ["Define la fecha límite y la reunión de la fase siguiente."];
  const e: string[] = [];
  if (d <= now) e.push("La fecha límite de la fase siguiente debe ser futura.");
  if (m - d < MIN_HOURS_DELIVERY_BEFORE_MEETING * H) e.push(`La entrega debe ser al menos ${MIN_HOURS_DELIVERY_BEFORE_MEETING} h antes de la reunión.`);
  return e;
}

/** Validation round: future deadline for the answers and a validation meeting after it. */
export function validateRound(due: string, meeting: string, now = Date.now()): string[] {
  const [d, m] = [t(due), t(meeting)];
  if (Number.isNaN(d)) return ["Elige una fecha límite futura."];
  if (Number.isNaN(m)) return ["Elige la fecha de la reunión de validación."];
  const e: string[] = [];
  if (d <= now) e.push("Elige una fecha límite futura.");
  if (m <= d) e.push("La reunión de validación debe ser posterior a la fecha límite de respuestas.");
  return e;
}

/**
 * The next meeting reviews everything delivered: it should be ≥24 h after the latest task due date (end of that day).
 * Returns a warning (not an error) when it is not.
 */
export function meetingWarning(meeting: string, taskDueDates: (string | null)[]): string | null {
  const dues = taskDueDates.filter((x): x is string => !!x).sort();
  const m = t(meeting);
  if (!dues.length || Number.isNaN(m)) return null;
  const last = dues.at(-1)!;
  return m < Date.parse(`${last}T23:59:59`) + 24 * H
    ? `La tarea con fecha más lejana vence el ${last}: la reunión debería ser al menos 24 h después para revisar todo lo entregado.`
    : null;
}

/** Suggested dates for one phase: deadline in `days`, meeting 48 h later at `meetingHour`. */
export function suggestPhaseDates(from: Date, days = 5, meetingHour = 19) {
  const meeting = new Date(from.getTime() + (days + 2) * 24 * H);
  meeting.setHours(meetingHour, 0, 0, 0);
  const due = new Date(meeting.getTime() - MIN_HOURS_DELIVERY_BEFORE_MEETING * H);
  return { due_at: due.toISOString(), meeting_at: meeting.toISOString() };
}

/** Full calendar (tests and demo seeds): each phase lasts `weeks`, meeting on the last day, deadline 48 h before. */
export function suggestSchedule(start: Date, weeks = 1, meetingHour = 19): ScheduleRow[] {
  return Array.from({ length: 6 }, (_, n) => {
    const opens = new Date(start.getTime() + n * weeks * 7 * 24 * H);
    const meeting = new Date(opens.getTime() + (weeks * 7 - 1) * 24 * H);
    meeting.setHours(meetingHour, 0, 0, 0);
    const due = new Date(meeting.getTime() - MIN_HOURS_DELIVERY_BEFORE_MEETING * H);
    return { phase_number: n, opens_at: opens.toISOString(), due_at: due.toISOString(), meeting_at: meeting.toISOString() };
  });
}
