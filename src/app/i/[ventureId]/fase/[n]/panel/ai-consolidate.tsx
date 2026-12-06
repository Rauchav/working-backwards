"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type Run = { id: string; status: string; step: number; error: string | null; mock: boolean; cost_usd: number } | null;

/** Drives the step-by-step agent from the browser: start, then call the next step until done. Resumable. */
export function AiConsolidate({ ventureId, phase, lastRun, disabled, kind = "consolidation" }: { ventureId: string; phase: number; lastRun: Run; disabled?: boolean; kind?: "consolidation" | "final_report" }) {
  const report = kind === "final_report";
  const router = useRouter();
  const [labels, setLabels] = useState<string[]>([]);
  const [step, setStep] = useState(lastRun?.step ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resumable = lastRun && lastRun.status !== "done";

  async function call(body: object) {
    const res = await fetch("/api/ai/consolidate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ventureId, phase, kind, ...body }) });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? "Error");
    if (json.labels) setLabels(json.labels);
    setStep(json.step);
    return json as { runId: string; done: boolean };
  }

  async function go(resumeId?: string) {
    setBusy(true);
    setError(null);
    try {
      let r = resumeId ? { runId: resumeId, done: false } : await call({});
      for (let guard = 0; !r.done && guard < 60; guard++) r = await call({ runId: r.runId });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="gold" size="lg" disabled={busy || disabled} onClick={() => go()}>
          {busy ? (report ? "Claude está escribiendo el informe…" : "Claude está consolidando…")
            : report ? (lastRun?.status === "done" ? "Generar el informe de nuevo" : "Generar informe final con Claude")
            : lastRun?.status === "done" ? "Consolidar con Claude de nuevo" : "Consolidar con Claude"}
        </Button>
        {resumable && !busy && <Button variant="outline" size="lg" onClick={() => go(lastRun!.id)}>Reanudar</Button>}
      </div>
      {(busy || labels.length > 0) && (
        <ol className="space-y-0.5 text-sm" aria-live="polite">
          {labels.map((l, i) => <li key={l}>{i < step ? "✔" : i === step && busy ? "⏳" : "○"} {l}</li>)}
        </ol>
      )}
      {lastRun && !busy && (
        <p className="text-xs text-muted-foreground">
          Última corrida: {lastRun.status === "done" ? "terminada" : lastRun.status}{lastRun.mock ? " (modo simulado, sin costo)" : ` · costo US$ ${Number(lastRun.cost_usd).toFixed(3)}`}
          {lastRun.error ? ` · avisos: ${lastRun.error}` : ""}
        </p>
      )}
      {error && <p role="alert" className="text-sm font-semibold text-red">⚠ {error}</p>}
    </div>
  );
}
