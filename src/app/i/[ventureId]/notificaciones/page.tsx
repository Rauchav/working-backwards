import { fmtDate, getVentureContext } from "@/lib/venture";

type N = { id: string; to_email: string; kind: string; subject: string; body: string; status: string; created_at: string };
const STATUS: Record<string, string> = { simulated: "Simulado (no enviado)", sent: "Enviado", failed: "Falló", queued: "En cola" };

export default async function NotificationsPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { supabase, tz, venture } = await getVentureContext(ventureId);
  const { data } = await supabase.from("notifications").select("*").eq("venture_id", ventureId)
    .order("created_at", { ascending: false }).limit(100).returns<N[]>();
  return (
    <>
      <h1 className="text-2xl font-black text-navy">Correos</h1>
      <p className="text-sm text-muted-foreground">
        {venture.is_test ? "Idea de prueba: los correos se simulan y se muestran aquí, sin enviarse." : "Registro de correos de esta idea."}
      </p>
      {!data?.length && <p>Aún no hay correos.</p>}
      <ul className="space-y-3">
        {data?.map((n) => (
          <li key={n.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap justify-between gap-2 text-xs font-bold text-muted-foreground">
              <span>Para: {n.to_email}</span>
              <span>{fmtDate(n.created_at, tz)} · {STATUS[n.status] ?? n.status}</span>
            </div>
            <p className="mt-1 font-extrabold text-navy">{n.subject}</p>
            <pre className="mt-2 whitespace-pre-wrap font-sans text-sm">{n.body}</pre>
          </li>
        ))}
      </ul>
    </>
  );
}
