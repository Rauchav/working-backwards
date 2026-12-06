import { redirect } from "next/navigation";
import { currentPhase, getVentureContext } from "@/lib/venture";
import { ScheduleForm } from "./schedule-form";

export default async function CalendarPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { venture, phases, role, isOwner } = await getVentureContext(ventureId);
  if (role !== "consolidator" && !isOwner) redirect(`/i/${ventureId}`);
  return (
    <>
      <h1 className="text-2xl font-black text-navy">Calendario de {venture.name}</h1>
      <p className="text-sm text-muted-foreground">
        El cronograma es progresivo: solo se define la fecha límite y la reunión de la fase que está abierta (o por abrir).
        Las fechas de las fases siguientes se definen al cerrar cada reunión. La entrega debe ser al menos 48 h antes de la reunión.
        Las fechas se muestran en la hora de tu navegador.
      </p>
      <ScheduleForm
        ventureId={ventureId}
        canEdit={role === "consolidator"}
        phases={phases.map((p) => ({ phase_number: p.phase_number, opens_at: p.opens_at, due_at: p.due_at, meeting_at: p.meeting_at, status: p.status }))}
        brief={{ start: venture.brief?.start_date, weeks: venture.brief?.phase_weeks }}
        video={venture.video_link ?? venture.brief?.video_link ?? ""}
        minCommitted={venture.min_committed}
        current={currentPhase(phases)?.phase_number ?? null}
      />
    </>
  );
}
