import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { WhatNow } from "@/components/what-now";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { isOwnerEmail } from "@/lib/owner";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { PHASES } from "@/method/blueprint";
import { UploadPack } from "./upload-pack";

type VentureRow = { id: string; name: string; status: string; is_test: boolean; created_by: string; decision: string | null };
type Summary = { active: number; pending: number; committed: number; current_phase: number | null; current_status: string | null };

const STATUS: Record<string, string> = { draft: "Borrador: falta aprobar", published: "En validación", decided: "Decisión tomada", archived: "Archivada" };
const PHASE_STATUS: Record<string, string> = { locked: "por abrir", open: "respuestas abiertas", consolidating: "consolidando", published: "matriz publicada" };

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const owner = isOwnerEmail(user.email);

  const { data: ventures } = await supabase.from("ventures").select("id, name, status, is_test, created_by, decision")
    .order("created_at", { ascending: false }).returns<VentureRow[]>();
  const summaries = await Promise.all(
    (ventures ?? []).map(async (v) => {
      const { data } = await supabase.rpc("venture_summary", { v: v.id }).maybeSingle<Summary>();
      return [v.id, data] as const;
    }),
  );
  const sum = Object.fromEntries(summaries);

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black text-navy">{owner ? "Mis ideas" : "Tus ideas"}</h1>
          {owner && (
            <div className="flex flex-wrap gap-2">
              <Link href="/ideas/nueva" className={buttonVariants({ variant: "gold", size: "lg" })}>+ Nueva idea de negocio</Link>
              <Link href="/zona-de-pruebas" className={buttonVariants({ variant: "outline", size: "lg" })}>Zona de pruebas</Link>
            </div>
          )}
        </div>

        {!ventures?.length &&
          (owner ? (
            <WhatNow
              title="Crea tu primera idea de negocio"
              steps={[
                "Pulsa “+ Nueva idea de negocio” y responde los 6 bloques (la primera pregunta es el nombre del negocio).",
                "Revisa y aprueba la validación que redacta Claude.",
                "Únete como participante y comparte el enlace de invitación con tus socios.",
              ]}
              action={{ label: "+ Nueva idea de negocio", href: "/ideas/nueva" }}
            />
          ) : (
            <WhatNow
              title="Únete a una idea con tu enlace de invitación"
              steps={["Pide a quien te invitó el enlace (termina en /unirse/CÓDIGO) y ábrelo con este mismo correo.", "El Consolidador de la idea aprobará tu ingreso."]}
            />
          ))}

        <ul className="grid gap-4 sm:grid-cols-2">
          {ventures?.map((v) => {
            const s = sum[v.id];
            const href = v.status === "draft" ? `/ideas/${v.id}/vista-previa` : `/i/${v.id}`;
            return (
              <li key={v.id}>
                <Link href={href} className="block h-full rounded-2xl border bg-card p-5 shadow-sm transition hover:border-blue">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-lg font-extrabold text-navy">{v.name}</h2>
                    {v.is_test && <Badge className="bg-orange/15 text-orange ring-1 ring-inset ring-orange/30">PRUEBA</Badge>}
                  </div>
                  <p className="mt-1 text-sm font-semibold">{v.decision ? `Decisión: ${v.decision}` : STATUS[v.status] ?? v.status}</p>
                  {s && v.status === "published" && (
                    <>
                      {s.current_phase !== null && (
                        <p className="text-sm text-muted-foreground">
                          {PHASES[s.current_phase].short} · {PHASE_STATUS[s.current_status ?? ""] ?? s.current_status}
                        </p>
                      )}
                      <p className="text-sm text-muted-foreground">
                        {s.active} participantes · {s.committed} comprometidos{s.pending ? ` · ${s.pending} pendientes` : ""}
                      </p>
                    </>
                  )}
                  {v.status === "draft" && <span className={cn(buttonVariants({ variant: "link" }), "px-0")}>Revisar y aprobar →</span>}
                </Link>
              </li>
            );
          })}
        </ul>

        {owner && <UploadPack />}
      </main>
    </>
  );
}
