"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { downloadPack } from "../../actions";

export function ExportButton({ ventureId }: { ventureId: string }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(async () => {
      const r = await downloadPack(ventureId);
      if (!r.ok) return;
      const url = URL.createObjectURL(new Blob([r.data as string], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: "idea.pack.json" });
      a.click();
      URL.revokeObjectURL(url);
    })}>
      {pending ? "Exportando…" : "Exportar paquete"}
    </Button>
  );
}
