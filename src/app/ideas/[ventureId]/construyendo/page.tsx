import { AppHeader } from "@/components/app-header";
import { getUser } from "@/lib/supabase/server";
import { Building } from "./building";

export default async function BuildingPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const user = await getUser();
  return (
    <>
      <AppHeader email={user?.email} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <h1 className="text-2xl font-black text-navy">Redactando la validación</h1>
        <Building ventureId={ventureId} />
      </main>
    </>
  );
}
