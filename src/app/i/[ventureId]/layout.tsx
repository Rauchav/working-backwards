import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { getVentureContext, currentPhase } from "@/lib/venture";

export default async function VentureLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { venture, user, role, isOwner, phases, onboarded } = await getVentureContext(ventureId);
  const t = venture.theme ?? {};
  const style = {
    ...(t.primary ? { "--primary": t.primary } : {}),
    ...(t.accent ? { "--brand-accent": t.accent } : {}),
    ...(t.font ? { "--font-nunito": `'${t.font}', system-ui, sans-serif`, fontFamily: `'${t.font}', system-ui, sans-serif` } : {}),
  } as React.CSSProperties;
  const cur = currentPhase(phases);
  const base = `/i/${ventureId}`;
  const nav = [
    { href: base, label: "Mapa" },
    ...(role && onboarded && cur && cur.status !== "locked" ? [{ href: `${base}/fase/${cur.phase_number}`, label: cur.phase_number === 0 ? "Preparación" : `Fase ${cur.phase_number}` }] : []),
    ...(role ? [{ href: `${base}/tareas`, label: "Tareas" }] : []),
    ...(role === "consolidator" || isOwner ? [{ href: `${base}/equipo`, label: "Equipo" }] : []),
    { href: `${base}/ayuda`, label: "Ayuda" },
  ];

  return (
    <div style={style}>
      {t.font && (
        <link rel="stylesheet" href={`https://fonts.googleapis.com/css2?family=${encodeURIComponent(t.font)}:wght@400;700;900&display=swap`} />
      )}
      <AppHeader email={user.email} logoUrl={t.logoUrl} ideaName={venture.name} />
      {venture.is_test && (
        <div role="status" className="bg-orange px-4 py-1 text-center text-sm font-extrabold text-navy">
          PRUEBA — los correos se simulan y estos datos se pueden borrar
        </div>
      )}
      <nav aria-label="Secciones de la idea" className="border-b bg-card">
        <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4">
          <span className="mr-2 hidden shrink-0 items-center font-black text-navy sm:flex">{venture.name}</span>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="shrink-0 rounded-md px-3 py-2.5 text-sm font-bold text-blue hover:bg-muted">
              {n.label}
            </Link>
          ))}
        </div>
      </nav>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">{children}</main>
    </div>
  );
}
