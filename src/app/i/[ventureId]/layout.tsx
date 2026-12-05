import Link from "next/link";
import { AppHeader } from "@/components/app-header";
import { getVentureContext, currentPhase } from "@/lib/venture";

export default async function VentureLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const { venture, user, role, isOwner, phases, onboarded } = await getVentureContext(ventureId);
  const cur = currentPhase(phases);
  const base = `/i/${ventureId}`;
  const nav = [
    { href: base, label: "Mapa" },
    ...(role && onboarded && cur && cur.status !== "locked" ? [{ href: `${base}/fase/${cur.phase_number}`, label: cur.phase_number === 0 ? "Preparación" : `Fase ${cur.phase_number}` }] : []),
    ...(role ? [{ href: `${base}/tareas`, label: "Tareas" }, { href: `${base}/evidencias`, label: "Evidencias" }] : []),
    ...(role === "consolidator" || isOwner ? [{ href: `${base}/equipo`, label: "Equipo" }] : []),
    { href: `${base}/ayuda`, label: "Ayuda" },
  ];

  return (
    <div>
      <AppHeader email={user.email} />
      {venture.is_test && (
        <div role="status" className="border-b border-orange/20 bg-orange/10 px-4 py-1.5 text-center text-xs font-semibold tracking-wide text-orange">
          PRUEBA — los correos se simulan y estos datos se pueden borrar
        </div>
      )}
      <nav aria-label="Secciones de la idea" className="border-b bg-background/40">
        <div className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4">
          <span className="mr-3 hidden shrink-0 items-center border-r pr-4 text-sm font-semibold text-foreground sm:flex">{venture.name}</span>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="shrink-0 rounded-md px-3 py-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
              {n.label}
            </Link>
          ))}
        </div>
      </nav>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">{children}</main>
    </div>
  );
}
