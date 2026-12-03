"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { uploadPack } from "./ideas/actions";

export function UploadPack() {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="rounded-2xl border bg-card p-5">
      <summary className="cursor-pointer font-extrabold text-navy">Cargar paquete de contenido (.pack.json)</summary>
      <form
        className="mt-3 space-y-3"
        action={(fd) => start(async () => {
          setError(null);
          const r = await uploadPack(fd);
          if (r && !r.ok) setError(r.error);
        })}
      >
        <input name="file" type="file" accept=".json,application/json" required aria-label="Archivo del paquete" className="block text-sm" />
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" name="is_test" /> Es una prueba
        </label>
        <Button type="submit" disabled={pending}>{pending ? "Cargando…" : "Cargar como borrador"}</Button>
        <p className="text-xs text-muted-foreground">Se crea un borrador. Lo revisas en la vista previa y lo apruebas; nada se publica antes.</p>
        {error && <p role="alert" className="text-sm font-semibold text-red">⚠ {error}</p>}
      </form>
    </details>
  );
}
