import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { ActionButton } from "@/components/action-button";
import { createAdminClient, getUser } from "@/lib/supabase/server";
import { isOwnerEmail } from "@/lib/owner";
import { planReset } from "@/lib/reset";
import { PHASES } from "@/method/blueprint";
import { skipDeadline } from "../i/[ventureId]/fase/[n]/panel/test-actions";
import { deleteTestIdeas } from "./actions";

export default async function TestZone() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (!isOwnerEmail(user.email)) redirect("/");
  const db = createAdminClient();
  const plan = await planReset(db, "tests", (process.env.OWNER_EMAILS ?? "").split(",").map((e) => e.trim()));
  const { data: phases } = plan.ventures.length
    ? await db.from("venture_phases").select("venture_id, phase_number, status").in("venture_id", plan.ventures.map((v) => v.id)).neq("status", "closed").order("phase_number")
    : { data: [] };
  const cur = (id: string) => phases?.find((p) => p.venture_id === id);
  const rows = Object.entries(plan.counts).filter(([, n]) => n);

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <h1 className="text-2xl font-black text-navy">Zona de pruebas</h1>

        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="text-lg font-black text-navy">Ideas de prueba ({plan.ventures.length})</h2>
          {!plan.ventures.length && <p className="text-sm">No hay ideas de prueba. Crea una con “+ Nueva idea de negocio” → “Es una prueba”, o ejecuta <code>npm run seed:demo</code>.</p>}
          <ul className="space-y-2">
            {plan.ventures.map((v) => {
              const p = cur(v.id);
              return (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                  <Link href={`/i/${v.id}`} className="font-bold text-blue underline">{v.name}</Link>
                  <span>{p ? `${PHASES[p.phase_number].short} · ${p.status}` : "borrador o terminada"}</span>
                  {p?.status === "open" && (
                    <ActionButton action={skipDeadline.bind(null, v.id, p.phase_number)} label="Acelerar tiempo: vencer la fecha límite" variant="outline" size="sm" done="La fecha límite ya venció para esta idea." />
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="space-y-3 rounded-xl border border-red/40 bg-card p-4">
          <h2 className="text-lg font-black text-navy">Eliminar ideas de prueba</h2>
          <p className="text-sm">Se borrarán <strong>{plan.ventures.length} ideas</strong>, sus datos, <strong>{plan.files.length} archivos</strong> y <strong>{plan.users.length} cuentas</strong> creadas solo para ellas{plan.users.length ? ` (${plan.users.map((u) => u.email).join(", ")})` : ""}. Nunca se borran las cuentas de propietario ni las ideas reales.</p>
          {rows.length > 0 && <p className="text-xs text-muted-foreground">Filas: {rows.map(([t, n]) => `${t} ${n}`).join(" · ")}</p>}
          {plan.ventures.length > 0 && (
            <ActionButton action={deleteTestIdeas} label="Eliminar ideas de prueba" variant="destructive" size="lg" confirmText="ELIMINAR PRUEBAS" sendConfirm done="Ideas de prueba eliminadas." />
          )}
          <p className="text-xs">Para un reinicio completo (todas las ideas) usa el CLI: ver <code>docs/RESET.md</code>.</p>
        </section>

        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="text-lg font-black text-navy">Cómo probar los 3 roles con varios correos</h2>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Usa alias de Gmail que llegan a tu misma bandeja: <code>tunombre+consolidador@gmail.com</code>, <code>tunombre+facilitador@gmail.com</code>, <code>tunombre+socio@gmail.com</code>.</li>
            <li>Abre 3 perfiles de navegador o ventanas privadas distintas, una por rol (cada ventana guarda su propia sesión).</li>
            <li>Crea una idea con “Es una prueba”, apruébala y copia el enlace de invitación (Equipo).</li>
            <li>En cada ventana: entra con un alias, abre el enlace, completa la bienvenida y elige el rol. Aprueba los ingresos desde el Consolidador.</li>
            <li>En ideas de prueba los correos no se envían: aparecen en Equipo → “Ver correos enviados y simulados”. Usa “Rellenar con respuestas de ejemplo” y “Acelerar tiempo” para avanzar rápido.</li>
            <li>Verifica: un Socio no ve respuestas ajenas antes de publicar; la Fase 2 no abre hasta cerrar la puerta 1; un Socio no puede publicar ni cerrar; cada rol ve su tarjeta “¿Qué hago ahora?”.</li>
            <li>Al terminar: “Eliminar ideas de prueba”.</li>
          </ol>
        </section>
      </main>
    </>
  );
}
