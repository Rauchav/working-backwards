// "¿Qué hago ahora?" — next concrete step by role and state (docs/spec/MANUAL_POR_ROL.md). Pure function.
import { PHASES } from "@/method/blueprint";

export type WhatNowInput = {
  ventureId: string;
  ideaName: string;
  joinCode: string | null;
  isOwner: boolean;
  memberStatus: "pending" | "active" | "rejected" | null;
  role: "consolidator" | "facilitator" | "partner" | null;
  committed: boolean;
  decision: string | null;
  committedCount: number;
  minCommitted: number;
  pendingApprovals: number;
  scheduleSet: boolean;
  phase: { number: number; status: string; round: number } | null;
  submitted: boolean;
  votedGate: boolean;
};
export type WhatNowCard = { title: string; steps: string[]; action?: { label: string; href: string } };

export function whatNow(s: WhatNowInput): WhatNowCard {
  const base = `/i/${s.ventureId}`;
  const N = s.ideaName;

  if (!s.memberStatus) {
    return s.isOwner && s.joinCode
      ? {
          title: `Únete a ${N} como participante`,
          steps: ["Como propietario creaste la idea; para responder y administrarla, entra como participante.", "Comparte después el enlace de invitación con tus socios."],
          action: { label: "Unirme a la idea", href: `/unirse/${s.joinCode}` },
        }
      : { title: "Esta idea aún no está publicada", steps: ["Revisa y aprueba la vista previa de su contenido."], action: { label: "Ver vista previa", href: `/ideas/${s.ventureId}/vista-previa` } };
  }
  if (s.memberStatus === "rejected") return { title: "Tu pedido de ingreso no fue aprobado", steps: ["Si crees que es un error, escribe al Consolidador de la idea."] };
  if (!s.committed) {
    return {
      title: "Completa tu bienvenida",
      steps: ["Tus datos y tu rol.", "El método en 5 pasos y un minitest de 3 preguntas.", "Tus tareas, tu calendario y tu compromiso."],
      action: { label: "Continuar la bienvenida", href: `${base}/bienvenida` },
    };
  }
  if (s.memberStatus === "pending") {
    return { title: "Tu ingreso está pendiente de aprobación", steps: [`El Consolidador de ${N} debe aprobarte. Te avisaremos por correo.`] };
  }
  if (s.decision) {
    return {
      title: `Decisión registrada: ${s.decision}`,
      steps: ["Revisa el plan de los próximos 7 días.", "Entrega tus tareas con su evidencia antes de la fecha."],
      action: { label: "Ver mis tareas", href: `${base}/tareas` },
    };
  }

  const cons = s.role === "consolidator", faci = s.role === "facilitator";
  const p = s.phase;
  if (!p) return { title: "Validación terminada", steps: ["Todas las fases están cerradas."] };
  const phaseTitle = PHASES[p.number].short;
  const phaseHref = `${base}/fase/${p.number}`;

  if (p.status === "locked") {
    if (!cons) return { title: `Espera la apertura de ${p.number === 0 ? "la Preparación" : `la Fase ${p.number}`}`, steps: ["El Consolidador la abrirá cuando el equipo esté listo. Te llegará un correo."] };
    const steps = [];
    if (!s.scheduleSet) steps.push(`Define la fecha límite y la reunión de ${p.number === 0 ? "la Preparación" : `la Fase ${p.number}`} (entrega ≥48 h antes de la reunión). Las fases siguientes se agendan al cerrar cada reunión.`);
    if (s.pendingApprovals) steps.push(`Aprueba ${s.pendingApprovals} pedido(s) de ingreso pendiente(s).`);
    if (s.committedCount < s.minCommitted) steps.push(`Faltan participantes comprometidos: ${s.committedCount} de ${s.minCommitted}. Comparte el enlace de invitación.`);
    if (!steps.length) steps.push(`Todo listo: abre ${p.number === 0 ? "la Preparación" : `la Fase ${p.number}`}.`);
    return { title: p.number === 0 ? "Prepara el arranque" : `Abre la Fase ${p.number}`, steps, action: { label: s.scheduleSet ? "Ir a Equipo y calendario" : "Definir calendario", href: s.scheduleSet ? `${base}/equipo` : `${base}/calendario` } };
  }

  if (p.status === "open") {
    if (!s.submitted) {
      return {
        title: `Responde ${p.number === 0 ? "la Preparación" : `la Fase ${p.number} · ${phaseTitle}`}${p.round > 1 ? ` (ronda ${p.round})` : ""}`,
        steps: [
          ...(p.number > 0 ? ["Lee los acuerdos de la fase anterior."] : []),
          ...(p.number === 1 ? ["Escribe primero tu comunicado de prensa del futuro y repasa su checklist."] : []),
          "Responde una pregunta por vez, solo y sin hablarlo con nadie. Se guarda solo.",
          "Revisa el resumen, corrige las alertas y pulsa Enviar.",
        ],
        action: { label: "Responder ahora", href: phaseHref },
      };
    }
    return cons
      ? { title: "Ya enviaste. Sigue las entregas del equipo", steps: ["Pulsa Recordar a quien falte.", "Cuando todos envíen o venza la fecha, pulsa Consolidar."], action: { label: "Abrir panel del Consolidador", href: `${phaseHref}/panel` } }
      : { title: "Ya enviaste tus respuestas", steps: ["Espera la matriz: el Consolidador la publicará antes de la reunión.", "No comentes tus respuestas con nadie hasta la reunión."] };
  }

  if (p.status === "consolidating") {
    return cons
      ? {
          title: "Revisa la consolidación y publica la matriz",
          steps: ["Revisa en orden: alertas de calidad, etiquetas, estado de cada pregunta, contradicciones, tareas y agenda.", "Corrige lo que no te convenza: todo lo de Claude es una propuesta.", "Pulsa Publicar matriz (24 a 48 h antes de la reunión)."],
          action: { label: "Abrir panel del Consolidador", href: `${phaseHref}/panel` },
        }
      : { title: "El Consolidador está preparando la matriz", steps: ["Te llegará un aviso cuando esté publicada, con instrucciones."] };
  }

  // published: meeting preparation, meeting and gate
  if (p.number === 5) {
    return cons
      ? { title: "Reunión final: registra la decisión", steps: ["El Facilitador conduce (2,5 h).", "Registra GO / AJUSTAR / NO-GO y el plan de 7 días."], action: { label: "Registrar decisión", href: `${phaseHref}/panel` } }
      : faci
        ? { title: "Conduce la reunión final (2,5 h)", steps: ["Regla de decisión, lectura, comunicado, hipótesis, scorecard, decisión y plan."], action: { label: "Abrir modo reunión", href: `${phaseHref}/reunion` } }
        : { title: "Prepárate para la reunión final", steps: ["Lee la matriz y el scorecard consolidado.", "Lleva tu posición GO / AJUSTAR / NO-GO."], action: { label: "Ver la matriz", href: `${phaseHref}/matriz` } };
  }
  if (cons) {
    return {
      title: "Reunión y cierre de la fase",
      steps: ["Registra acuerdos y crea las tareas propuestas con responsable y fecha.", "Al final, pulsa Cerrar reunión: confirma tareas y define la siguiente reunión (de validación si quedan pendientes; si no, la de la fase siguiente)."],
      action: { label: "Abrir panel del Consolidador", href: `${phaseHref}/panel` },
    };
  }
  if (faci) {
    return {
      title: "Prepara y conduce la reunión de 90 min",
      steps: ["Revisa la agenda (15 lectura, 45 diferencias, 15 “nadie sabe”, 15 puerta) y confirma el enlace.", "En cada diferencia pregunta: ¿dato que se averigua o decisión que tomamos?"],
      action: { label: "Abrir modo reunión", href: `${phaseHref}/reunion` },
    };
  }
  return {
    title: s.votedGate ? "Ya votaste la puerta" : "Lee la matriz y vota la puerta",
    steps: ["Lee la matriz (15 min en silencio) y marca con ⭐ los 2 o 3 puntos que quieres discutir.", "En la reunión, marca las casillas de la puerta que aceptas. Si falta algo, escríbelo."],
    action: { label: "Ver la matriz", href: `${phaseHref}/matriz` },
  };
}
