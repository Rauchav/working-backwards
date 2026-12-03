// Calendar rules: opening < deadline, deadline ≥48 h before the meeting, phases in order.
import { MIN_HOURS_DELIVERY_BEFORE_MEETING } from "@/method/blueprint";

export type ScheduleRow = { phase_number: number; opens_at: string; due_at: string; meeting_at: string };
const H = 3600_000;

export function validateSchedule(rows: ScheduleRow[]): string[] {
  const errors: string[] = [];
  const sorted = [...rows].sort((a, b) => a.phase_number - b.phase_number);
  sorted.forEach((r, i) => {
    const name = r.phase_number === 0 ? "Preparación" : `Fase ${r.phase_number}`;
    const [o, d, m] = [r.opens_at, r.due_at, r.meeting_at].map((x) => (x ? Date.parse(x) : NaN));
    if ([o, d, m].some(Number.isNaN)) return errors.push(`${name}: completa apertura, fecha límite y reunión.`);
    if (d <= o) errors.push(`${name}: la fecha límite debe ser posterior a la apertura.`);
    if (m - d < MIN_HOURS_DELIVERY_BEFORE_MEETING * H)
      errors.push(`${name}: la entrega debe ser al menos ${MIN_HOURS_DELIVERY_BEFORE_MEETING} h antes de la reunión.`);
    const prev = sorted[i - 1];
    if (prev && prev.meeting_at && o < Date.parse(prev.meeting_at))
      errors.push(`${name}: debe abrir después de la reunión de la fase anterior.`);
  });
  return errors;
}

/** Suggested calendar: each phase lasts `weeks`; meeting on the last day at `meetingHour`, deadline 48 h before. */
export function suggestSchedule(start: Date, weeks = 1, meetingHour = 19): ScheduleRow[] {
  return Array.from({ length: 6 }, (_, n) => {
    const opens = new Date(start.getTime() + n * weeks * 7 * 24 * H);
    const meeting = new Date(opens.getTime() + (weeks * 7 - 1) * 24 * H);
    meeting.setHours(meetingHour, 0, 0, 0);
    const due = new Date(meeting.getTime() - MIN_HOURS_DELIVERY_BEFORE_MEETING * H);
    return { phase_number: n, opens_at: opens.toISOString(), due_at: due.toISOString(), meeting_at: meeting.toISOString() };
  });
}
