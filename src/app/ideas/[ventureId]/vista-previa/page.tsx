import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { ActionButton } from "@/components/action-button";
import { buttonVariants } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { PHASES } from "@/method/blueprint";
import { newVersion, publishVersion } from "../../actions";
import { ContentEditor, type Row } from "./content-editor";
import { ExportButton } from "./export-button";
import { ThemeForm } from "./theme-form";

export default async function PreviewPage({ params }: { params: Promise<{ ventureId: string }> }) {
  const { ventureId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: venture } = await supabase.from("ventures").select("*").eq("id", ventureId).maybeSingle();
  if (!venture) notFound();
  if (venture.created_by !== user.id) redirect(`/i/${ventureId}`);

  const { data: versions } = await supabase.from("venture_content_versions").select("*").eq("venture_id", ventureId).order("version", { ascending: false });
  const ver = versions?.find((v) => v.status === "draft") ?? versions?.find((v) => v.status === "published");
  if (!ver) notFound();
  const draft = ver.status === "draft";

  const load = (t: string, order = "position") =>
    supabase.from(t).select("*").eq("version_id", ver.id).order("phase_number").order(order) as unknown as Promise<{ data: Row[] | null }>;
  const [{ data: phases }, { data: questions }, { data: gates }, { data: blocks }, { data: glossary }, { data: builder }] = await Promise.all([
    supabase.from("content_phases").select("*").eq("version_id", ver.id).order("phase_number") as unknown as Promise<{ data: Row[] | null }>,
    load("content_questions"),
    load("content_gate_items"),
    load("content_blocks"),
    supabase.from("content_glossary").select("*").eq("version_id", ver.id).order("term") as unknown as Promise<{ data: Row[] | null }>,
    supabase.from("builder_runs").select("status, mock, cost_usd, error").eq("venture_id", ventureId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  return (
    <>
      <AppHeader email={user.email} />
      {venture.is_test && <div className="bg-orange py-1 text-center text-sm font-extrabold text-navy">PRUEBA</div>}
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-blue">Vista previa · versión {ver.version} · {draft ? "borrador editable" : "publicada (fija)"}</p>
            <h1 className="text-2xl font-black text-navy">{venture.name}</h1>
            {builder && <p className="text-xs text-muted-foreground">Redactado por {builder.mock ? "la plantilla (modo simulado)" : "Claude"}{builder.error ? ` · aviso: ${builder.error}` : ""}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <ExportButton ventureId={ventureId} />
            {venture.status !== "draft" && <Link href={`/i/${ventureId}`} className={buttonVariants({ variant: "outline" })}>Ir a la idea</Link>}
          </div>
        </div>

        <section className="rounded-2xl border-2 border-gold bg-card p-5">
          <p className="text-xs font-extrabold uppercase tracking-wide text-blue">¿Qué hago ahora?</p>
          {draft ? (
            <>
              <h2 className="text-lg font-extrabold text-navy">Revisa todo el contenido y apruébalo</h2>
              <p className="mt-1 text-sm">Puedes reescribir, agregar o quitar preguntas, casillas de puerta, bloques y glosario. Nada se publica ni se invita a nadie sin tu aprobación. Al aprobar, esta versión queda fija.</p>
              <ActionButton
                className="mt-3"
                action={publishVersion.bind(null, ventureId, ver.id)}
                label={ver.version === 1 ? "Aprobar y publicar" : "Publicar nueva versión"}
                variant="gold"
                size="xl"
                {...(ver.version > 1 && !ver.reason ? { reasonLabel: "Motivo del cambio de versión" } : { confirmText: "APROBAR" })}
                done="Publicado. Ya puedes compartir el enlace de invitación."
              />
            </>
          ) : (
            <>
              <h2 className="text-lg font-extrabold text-navy">Contenido publicado</h2>
              <p className="mt-1 text-sm">Para cambiarlo, crea una versión nueva con el motivo. Las respuestas ya enviadas se conservan.</p>
              <ActionButton className="mt-3" action={newVersion.bind(null, ventureId)} label="Crear versión nueva" variant="outline" reasonLabel="Motivo del cambio" />
            </>
          )}
        </section>

        <ThemeForm ventureId={ventureId} theme={venture.theme ?? {}} />

        {PHASES.map((p) => (
          <ContentEditor
            key={p.number}
            ventureId={ventureId}
            versionId={ver.id}
            editable={draft}
            phaseNumber={p.number}
            spec={{ title: p.title, range: p.questionRange, hasGate: p.hasGate }}
            phase={phases?.find((x) => x.phase_number === p.number) ?? null}
            questions={(questions ?? []).filter((q) => q.phase_number === p.number)}
            gates={(gates ?? []).filter((g) => g.phase_number === p.number)}
            blocks={(blocks ?? []).filter((b) => b.phase_number === p.number)}
          />
        ))}

        <ContentEditor ventureId={ventureId} versionId={ver.id} editable={draft} glossary={glossary ?? []} />
      </main>
    </>
  );
}
