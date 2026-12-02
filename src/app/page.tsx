import Link from "next/link";
import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { WhatNow } from "@/components/what-now";
import { Badge } from "@/components/ui/badge";
import { isOwnerEmail } from "@/lib/owner";
import { createClient } from "@/lib/supabase/server";

type VentureRow = { id: string; name: string; status: string; is_test: boolean; created_by: string };

export default async function HomePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const owner = isOwnerEmail(user.email);

  const { data: ventures } = await supabase
    .from("ventures")
    .select("id, name, status, is_test, created_by")
    .order("created_at", { ascending: false })
    .returns<VentureRow[]>();

  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <h1 className="text-2xl font-black text-navy">{owner ? "Mis ideas" : "Tus ideas"}</h1>

        {!ventures?.length &&
          (owner ? (
            <WhatNow
              title="Crea tu primera idea de negocio"
              steps={[
                "Pulsa “+ Nueva idea de negocio” y responde los 6 bloques (la primera pregunta es el nombre del negocio).",
                "Revisa y aprueba la validación que redacta Claude.",
                "Comparte el enlace de invitación con tus socios.",
              ]}
            />
          ) : (
            <WhatNow
              title="Únete a una idea con tu enlace de invitación"
              steps={[
                "Pide a quien te invitó el enlace (termina en /unirse/CÓDIGO) y ábrelo con este mismo correo.",
                "El Consolidador de la idea aprobará tu ingreso.",
              ]}
            />
          ))}

        <ul className="grid gap-4 sm:grid-cols-2">
          {ventures?.map((v) => (
            <li key={v.id}>
              <Link href={`/i/${v.id}`} className="block rounded-2xl border bg-card p-5 shadow-sm transition hover:border-blue">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-lg font-extrabold text-navy">{v.name}</h2>
                  {v.is_test && <Badge className="bg-orange text-white">PRUEBA</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">Estado: {STATUS[v.status] ?? v.status}</p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}

const STATUS: Record<string, string> = {
  draft: "Borrador (sin publicar)",
  published: "En validación",
  decided: "Decisión tomada",
  archived: "Archivada",
};
