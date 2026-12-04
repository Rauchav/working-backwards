"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { BRIEF_BLOCKS, missingRequired, type Brief, type BriefField } from "@/method/brief";
import { createIdea } from "../actions";

const DRAFT_KEY = "wb-new-idea-draft";

export function NewIdeaWizard({ aiOn }: { aiOn: boolean }) {
  const router = useRouter();
  const [block, setBlock] = useState(0);
  const [brief, setBrief] = useState<Brief>({ phase_weeks: "1", pr_horizon: "12 a 18 meses", language: "Español", ui_language: "Español", participants: "3" });
  const [files, setFiles] = useState<File[]>([]);
  const [isTest, setIsTest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { try { const d = localStorage.getItem(DRAFT_KEY); if (d) setBrief(JSON.parse(d)); } catch { /* no storage */ } }, []);
  useEffect(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(brief)); } catch { /* no storage */ } }, [brief]);

  const last = BRIEF_BLOCKS.length - 1;
  const missingHere = missingRequired(brief, block);
  const set = (k: string, v: string) => setBrief((b) => ({ ...b, [k]: v }));

  function next() {
    if (missingHere.length) return setError(`Completa: ${missingHere.join(", ")} (o escribe “no sé”).`);
    setError(null);
    setBlock(block + 1);
    window.scrollTo({ top: 0 });
  }

  function submit() {
    start(async () => {
      setError(null);
      const r = await createIdea(brief, isTest);
      if (!r.ok) return setError(r.error);
      const id = r.data as string;
      const supabase = createClient();
      for (const f of files) {
        await supabase.storage.from("files").upload(`${id}/references/${Date.now()}-${f.name.replace(/[^\w.-]+/g, "_")}`, f);
      }
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      router.push(`/ideas/${id}/construyendo`);
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-sm font-bold text-blue">Bloque {block + 1} de {BRIEF_BLOCKS.length}: {BRIEF_BLOCKS[block].title}</p>
        <Progress value={((block + 1) / BRIEF_BLOCKS.length) * 100} className="mt-2" aria-label={`Bloque ${block + 1} de ${BRIEF_BLOCKS.length}`} />
        <p className="mt-2 text-sm text-muted-foreground">Los campos con * son obligatorios. Si no sabes algo, escribe “no sé”: Claude lo convertirá en una pregunta a investigar.</p>
      </div>

      <section className="space-y-4">
        {BRIEF_BLOCKS[block].fields.map((f) => <Field key={f.key} f={f} value={brief[f.key] ?? ""} onChange={(v) => set(f.key, v)} />)}
        {block === 2 && (
          <div className="space-y-1">
            <Label htmlFor="refs">Documentos de referencia (modelo financiero, plan de negocio, observaciones)</Label>
            <input id="refs" type="file" multiple className="block text-sm" onChange={(e) => setFiles([...(e.target.files ?? [])].filter((f) => f.size <= 10_000_000))} />
            <p className="text-xs text-muted-foreground">Máx. 10 MB por archivo. Claude lee archivos de texto (.txt, .csv, .md); de Excel o PDF pega arriba los datos clave. Las proyecciones se tratan como hipótesis.</p>
            {files.length > 0 && <p className="text-xs">{files.map((f) => f.name).join(", ")}</p>}
          </div>
        )}
        {block === last && (
          <label className="flex items-start gap-3 rounded-xl border border-dashed border-orange/40 bg-card p-4">
            <input type="checkbox" className="mt-1 size-5" checked={isTest} onChange={(e) => setIsTest(e.target.checked)} />
            <span><strong>Es una prueba.</strong> Muestra el aviso PRUEBA, simula los correos, usa el agente sin costo (modo simulado) y se puede borrar desde la Zona de pruebas.</span>
          </label>
        )}
      </section>

      {block === last && (
        <p className="rounded-lg bg-muted p-3 text-sm">
          Al terminar, {isTest || !aiOn ? "se generará el contenido con la plantilla del método (modo simulado, sin costo)" : "Claude redactará toda la validación (preguntas, puertas, tablas y glosario)"}.
          Verás una vista previa completa y editable: nada se publica ni se invita sin tu aprobación.
        </p>
      )}
      {error && <p role="alert" className="font-semibold text-red">⚠ {error}</p>}
      <div className="flex justify-between gap-3">
        <Button variant="outline" size="lg" disabled={block === 0 || pending} onClick={() => setBlock(block - 1)}>← Atrás</Button>
        {block < last
          ? <Button variant="gold" size="lg" onClick={next}>Siguiente →</Button>
          : <Button variant="gold" size="xl" disabled={pending} onClick={submit}>{pending ? "Creando…" : "Crear y redactar la validación"}</Button>}
      </div>
    </div>
  );
}

function Field({ f, value, onChange }: { f: BriefField; value: string; onChange: (v: string) => void }) {
  const id = `b-${f.key}`;
  return (
    <div className="space-y-1">
      <div className="flex items-end justify-between gap-2">
        <Label htmlFor={id}>{f.label}{f.required && <span className="text-red"> *</span>}</Label>
        {f.required && f.key !== "name" && <button type="button" className="text-xs font-bold text-blue underline" onClick={() => onChange("no sé")}>No sé</button>}
      </div>
      {f.type === "select" ? (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-input bg-card px-2 text-sm">
          <option value="">Elegir…</option>{f.options!.map((o) => <option key={o}>{o}</option>)}<option>no sé</option>
        </select>
      ) : f.type === "textarea" || f.type === "list" ? (
        <Textarea id={id} rows={f.type === "list" ? 4 : 3} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input id={id} type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={value} placeholder={f.placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
    </div>
  );
}
