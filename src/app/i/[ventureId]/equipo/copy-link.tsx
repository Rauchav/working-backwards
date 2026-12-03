"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

export function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <code className="break-all rounded-lg bg-muted px-3 py-2 text-sm">{link}</code>
      <Button variant="gold" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>
        {copied ? "✔ Copiado" : "Copiar enlace"}
      </Button>
    </div>
  );
}
