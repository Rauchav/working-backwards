import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { WhatNow } from "@/components/what-now";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/server";

// Journey map lands in milestone 3/6; for now: idea header + membership state.
export default async function VenturePage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: venture } = await supabase.from("ventures").select("id, name, is_test").eq("id", ventureId).maybeSingle();
  if (!venture || !user) notFound();
  const { data: me } = await supabase
    .from("venture_members")
    .select("status, role")
    .eq("venture_id", ventureId)
    .eq("user_id", user.id)
    .maybeSingle();

  return (
    <>
      <AppHeader email={user.email} />
      {venture.is_test && (
        <div role="status" className="bg-orange py-1 text-center text-sm font-extrabold text-white">
          PRUEBA — los correos se simulan y los datos se pueden borrar
        </div>
      )}
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-black text-navy">{venture.name}</h1>
          {me?.status === "pending" && <Badge variant="outline">Pendiente de aprobación</Badge>}
        </div>
        {me?.status === "pending" && (
          <WhatNow
            title="Tu ingreso está pendiente"
            steps={[`El Consolidador de ${venture.name} debe aprobarte. Te avisaremos por correo.`]}
          />
        )}
      </main>
    </>
  );
}
