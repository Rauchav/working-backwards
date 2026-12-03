"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveTheme } from "../../actions";

type Theme = { primary?: string; accent?: string; font?: string; logoUrl?: string };

export function ThemeForm({ ventureId, theme }: { ventureId: string; theme: Theme }) {
  const [t, setT] = useState<Theme>(theme);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <details className="rounded-2xl border bg-card p-5">
      <summary className="cursor-pointer font-extrabold text-navy">Identidad visual (opcional)</summary>
      <p className="mt-2 text-sm text-muted-foreground">Si lo dejas vacío se usa el tema base de la plataforma.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="primary">Color principal</Label>
          <div className="flex gap-2"><input aria-label="Elegir color principal" type="color" value={t.primary ?? "#002356"} onChange={(e) => setT({ ...t, primary: e.target.value })} /><Input id="primary" value={t.primary ?? ""} onChange={(e) => setT({ ...t, primary: e.target.value })} placeholder="#002356" /></div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="accent">Color de acento</Label>
          <div className="flex gap-2"><input aria-label="Elegir color de acento" type="color" value={t.accent ?? "#E2A90B"} onChange={(e) => setT({ ...t, accent: e.target.value })} /><Input id="accent" value={t.accent ?? ""} onChange={(e) => setT({ ...t, accent: e.target.value })} placeholder="#E2A90B" /></div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="font">Tipografía (nombre en Google Fonts)</Label>
          <Input id="font" value={t.font ?? ""} onChange={(e) => setT({ ...t, font: e.target.value })} placeholder="Nunito" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="logo">URL del logo (https://…)</Label>
          <Input id="logo" value={t.logoUrl ?? ""} onChange={(e) => setT({ ...t, logoUrl: e.target.value })} />
        </div>
      </div>
      <Button className="mt-3" disabled={pending} onClick={() => start(async () => { const r = await saveTheme(ventureId, t); setMsg(r.ok ? "✔ Guardado" : `⚠ ${r.error}`); })}>Guardar identidad</Button>
      {msg && <p role="status" className="mt-2 text-sm font-semibold">{msg}</p>}
    </details>
  );
}
