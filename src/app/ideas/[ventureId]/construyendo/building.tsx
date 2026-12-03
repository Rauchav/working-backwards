"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function Building({ ventureId }: { ventureId: string }) {
  const router = useRouter();
  const [labels, setLabels] = useState<string[]>([]);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const run = useCallback(async () => {
    setError(null);
    try {
      for (let guard = 0; guard < 20; guard++) {
        const res = await fetch("/api/ai/build", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ventureId }) });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? "Error");
        setLabels(json.labels);
        setStep(json.step);
        if (json.done) return router.replace(`/ideas/${ventureId}/vista-previa`);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }, [ventureId, router]);

  useEffect(() => { if (!started.current) { started.current = true; run(); } }, [run]);

  return (
    <div className="space-y-4">
      <p>El Agente Constructor está redactando el contenido con el método Working Backwards. Puede tardar unos minutos; no cierres esta ventana.</p>
      <ol className="space-y-1" aria-live="polite">
        {labels.map((l, i) => <li key={l} className={i < step ? "text-green font-semibold" : ""}>{i < step ? "✔" : i === step ? "⏳" : "○"} {l}</li>)}
      </ol>
      {error && (
        <div className="space-y-2">
          <p role="alert" className="font-semibold text-red">⚠ {error}</p>
          <Button variant="gold" onClick={run}>Reanudar</Button>
        </div>
      )}
    </div>
  );
}
