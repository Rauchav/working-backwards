// Maps SQL function errors (raise exception 'code') to friendly Spanish messages.
export type ActionResult = { ok: true; data?: unknown } | { ok: false; error: string };

const ERRORS: Record<string, string> = {
  forbidden: "No tienes permiso para esta acción.",
  role_taken: "Ese rol ya está ocupado. Elige otro o pide un cambio al Consolidador.",
  not_enough_committed: "Aún no hay suficientes participantes comprometidos.",
  previous_phase_not_closed: "La fase anterior aún no está cerrada.",
  phase_not_locked: "La fase ya está abierta.",
  incomplete_answers: "Faltan respuestas o etiquetas.",
  not_all_submitted: "Aún no han enviado todos y la fecha límite no ha vencido.",
  gate_not_unanimous: "Aún no todos aceptaron todas las casillas de la puerta.",
  reason_required: "Debes escribir un motivo.",
  phase_not_open: "La fase no está abierta.",
  phase_not_published: "La matriz aún no está publicada.",
  phase_not_consolidating: "Primero pulsa Consolidar.",
  schedule_required: "Primero define la fecha límite y la reunión de la fase que se abre.",
  meeting_before_due: "La reunión de validación debe ser posterior a la fecha límite de respuestas.",
  delivery_48h_before_meeting: "La entrega debe ser al menos 48 h antes de la reunión.",
};

export function friendly(error: { message: string } | null): ActionResult {
  if (!error) return { ok: true };
  const key = Object.keys(ERRORS).find((k) => error.message.includes(k));
  console.error("action error:", key ?? error.message.slice(0, 200));
  return { ok: false, error: key ? ERRORS[key] : "No se pudo completar la acción. Inténtalo de nuevo." };
}

