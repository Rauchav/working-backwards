import { redirect } from "next/navigation";
import { fmtDate, getVentureContext } from "@/lib/venture";
import { PHASES } from "@/method/blueprint";
import { Onboarding } from "./onboarding";

export default async function WelcomePage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { supabase, user, venture, me, phases } = await getVentureContext(ventureId);
  if (!me) redirect(`/i/${ventureId}`);
  const [{ data: occupied }, { data: profile }] = await Promise.all([
    supabase.rpc("occupied_roles", { v: ventureId }) as unknown as Promise<{ data: { role: string; full_name: string | null }[] | null }>,
    supabase.from("profiles").select("full_name, whatsapp, city, timezone").eq("id", user.id).maybeSingle(),
  ]);
  const tz = me.timezone || "UTC";
  const calendar = PHASES.map((s) => {
    const p = phases.find((x) => x.phase_number === s.number);
    return { title: s.title, opens: fmtDate(p?.opens_at, tz), due: fmtDate(p?.due_at, tz), meeting: fmtDate(p?.meeting_at, tz), set: !!p?.meeting_at };
  });

  return (
    <Onboarding
      ventureId={ventureId}
      ideaName={venture.name}
      me={{
        ...me,
        full_name: me.full_name ?? profile?.full_name ?? "",
        email: me.email ?? user.email ?? "",
        whatsapp: me.whatsapp ?? profile?.whatsapp ?? "",
        city: me.city ?? profile?.city ?? "",
        timezone: me.timezone ?? profile?.timezone ?? "",
      }}
      occupied={occupied ?? []}
      calendar={calendar}
      videoLink={venture.video_link}
    />
  );
}
