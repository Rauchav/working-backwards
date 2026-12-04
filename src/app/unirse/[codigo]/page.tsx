import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { Button } from "@/components/ui/button";
import { createClient, getUser } from "@/lib/supabase/server";
import { notify } from "@/lib/notify";

export default async function JoinPage({ params, searchParams }: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { codigo } = await params;
  const { error } = await searchParams;
  const user = await getUser();

  async function join() {
    "use server";
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) redirect(`/login?next=${encodeURIComponent(`/unirse/${codigo}`)}`);
    const { data, error } = await supabase.rpc("join_venture", { code: codigo });
    if (error) redirect(`/unirse/${encodeURIComponent(codigo)}?error=1`);
    const { data: me } = await supabase.from("venture_members").select("status").eq("venture_id", data).eq("user_id", user.id).maybeSingle();
    if (me?.status === "pending") await notify.toRole(data, "consolidator", "join_request", { name: user.email }, "/equipo");
    redirect(`/i/${data}/bienvenida`);
  }

  return (
    <>
      <AppHeader email={user?.email} />
      <main className="mx-auto max-w-md space-y-4 px-4 py-10">
        <h1 className="text-2xl font-black text-navy">Unirte a una idea de negocio</h1>
        <p>
          Vas a pedir ingreso con <strong>{user?.email}</strong>. El Consolidador de la idea aprobará tu pedido; mientras
          tanto podrás completar tu bienvenida.
        </p>
        {error && (
          <p role="alert" className="font-semibold text-red">
            ⚠ El enlace no es válido o fue cambiado. Pide uno nuevo a quien te invitó.
          </p>
        )}
        <form action={join}>
          <Button type="submit" variant="gold" size="xl">Pedir ingreso</Button>
        </form>
      </main>
    </>
  );
}
