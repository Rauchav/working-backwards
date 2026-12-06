import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionButton } from "@/components/action-button";
import { VentureWhatNow } from "@/components/venture-what-now";
import { buttonVariants } from "@/components/ui/button";
import { getStatus, type Member } from "@/lib/venture";
import { PHASES, ROLES } from "@/method/blueprint";
import { approveMember, assignRole, openPhase, rotateCode } from "../actions";
import { CopyLink } from "./copy-link";
import { InviteForm } from "./invite-form";

export default async function TeamPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const s = await getStatus(ventureId);
  const { supabase, venture, role, isOwner, cur } = s;
  if (role !== "consolidator" && !isOwner) redirect(`/i/${ventureId}`);
  const { data: members } = await supabase.from("venture_members").select("*").eq("venture_id", ventureId).order("created_at").returns<Member[]>();
  const link = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/unirse/${venture.join_code}`;
  const isCons = role === "consolidator";
  const canOpen = isCons && cur?.status === "locked" && s.committedCount >= venture.min_committed && s.scheduleSet;
  const pending = (members ?? []).filter((m) => m.status === "pending");

  return (
    <>
      <VentureWhatNow ventureId={ventureId} />
      <h1 className="text-2xl font-black text-navy">Equipo y calendario</h1>

      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="inv">
        <h2 id="inv" className="text-lg font-black text-navy">Enlace de invitación</h2>
        {venture.join_code ? (
          <>
            <CopyLink link={link} />
            <ActionButton action={rotateCode.bind(null, ventureId)} label="Cambiar el código (si se filtró)" variant="outline" size="sm" confirmText="CAMBIAR" done="Código cambiado; el enlace anterior ya no sirve." />
            <InviteForm ventureId={ventureId} />
          </>
        ) : <p>La idea aún no está publicada.</p>}
      </section>

      <section className="space-y-3 rounded-xl border bg-card p-4" aria-labelledby="open">
        <h2 id="open" className="text-lg font-black text-navy">Arranque</h2>
        <ul className="space-y-1 text-sm">
          <li>{s.scheduleSet ? "✔" : "✖"} Fecha límite y reunión de la fase por abrir · <Link className="font-bold text-blue underline" href={`/i/${ventureId}/calendario`}>{isCons ? "Editar calendario" : "Ver calendario"}</Link></li>
          <li>{s.committedCount >= venture.min_committed ? "✔" : "✖"} Participantes comprometidos: {s.committedCount} de {venture.min_committed}</li>
          <li>{pending.length === 0 ? "✔" : "✖"} Pedidos de ingreso pendientes: {pending.length}</li>
        </ul>
        {cur?.status === "locked" && isCons && (
          canOpen
            ? <ActionButton action={openPhase.bind(null, ventureId, cur.phase_number)} label={cur.phase_number === 0 ? "Abrir Preparación" : `Abrir Fase ${cur.phase_number}`} variant="gold" size="xl" />
            : <p className="text-sm font-semibold">Cuando se cumplan las condiciones podrás abrir {cur.phase_number === 0 ? "la Preparación" : `la Fase ${cur.phase_number}`}.</p>
        )}
        {cur && cur.status !== "locked" && <p className="text-sm">En curso: <strong>{PHASES[cur.phase_number].title}</strong></p>}
      </section>

      <section className="space-y-3" aria-labelledby="mem">
        <h2 id="mem" className="text-lg font-black text-navy">Participantes</h2>
        <ul className="space-y-3">
          {(members ?? []).map((m) => (
            <li key={m.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-extrabold text-navy">{m.full_name ?? m.email ?? "Sin nombre"}</p>
                <div className="flex flex-wrap gap-1 text-xs font-bold">
                  <span className="rounded-full bg-muted px-2 py-0.5">{m.role ? ROLES[m.role].label : "Sin rol"}</span>
                  <span className={`rounded-full px-2 py-0.5 ${m.status === "active" ? "bg-green/15 text-green ring-1 ring-inset ring-green/30" : m.status === "pending" ? "bg-orange/15 text-orange ring-1 ring-inset ring-orange/30" : "bg-red/15 text-red ring-1 ring-inset ring-red/30"}`}>
                    {m.status === "active" ? "Activo" : m.status === "pending" ? "Pendiente" : "Rechazado"}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 ${m.committed_at ? "bg-green/15 text-green ring-1 ring-inset ring-green/30" : "bg-muted text-muted-foreground"}`}>{m.committed_at ? "✔ Comprometido" : "Sin compromiso"}</span>
                  {m.calendar_accepted_at && <span className="rounded-full bg-muted px-2 py-0.5">✔ Calendario</span>}
                </div>
              </div>
              <p className="text-sm text-muted-foreground">{[m.email, m.whatsapp, m.city].filter(Boolean).join(" · ")}</p>
              {m.role_change_request && <p className="mt-1 text-sm"><strong>Pide cambio de rol:</strong> {m.role_change_request}</p>}
              {m.calendar_change_request && <p className="mt-1 text-sm"><strong>Pide cambio de calendario:</strong> {m.calendar_change_request}</p>}
              <div className="mt-2 flex flex-wrap gap-2">
                {m.status === "pending" && (
                  <>
                    <ActionButton action={approveMember.bind(null, ventureId, m.id, true)} label="✔ Aprobar" variant="gold" />
                    <ActionButton action={approveMember.bind(null, ventureId, m.id, false)} label="Rechazar" variant="destructive" confirmText="RECHAZAR" />
                  </>
                )}
                {m.status === "active" && (isCons || isOwner) &&
                  (["consolidator", "facilitator", "partner"] as const).filter((r) => r !== m.role).map((r) => (
                    <ActionButton key={r} action={assignRole.bind(null, ventureId, m.id, r)} label={`Hacer ${ROLES[r].label}`} variant="outline" size="sm" />
                  ))}
              </div>
            </li>
          ))}
        </ul>
        <Link href={`/i/${ventureId}/notificaciones`} className={buttonVariants({ variant: "link" })}>Ver correos enviados y simulados</Link>
      </section>
    </>
  );
}
