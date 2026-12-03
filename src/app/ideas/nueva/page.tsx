import { redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { getUser } from "@/lib/supabase/server";
import { isOwnerEmail } from "@/lib/owner";
import { NewIdeaWizard } from "./wizard";

export default async function NewIdeaPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (!isOwnerEmail(user.email)) redirect("/");
  const aiOn = !!process.env.ANTHROPIC_API_KEY && process.env.AI_MOCK !== "1";
  return (
    <>
      <AppHeader email={user.email} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <h1 className="text-2xl font-black text-navy">Nueva idea de negocio</h1>
        <NewIdeaWizard aiOn={aiOn} />
      </main>
    </>
  );
}
