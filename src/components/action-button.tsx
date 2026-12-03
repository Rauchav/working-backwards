"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";

type Variant = "default" | "outline" | "gold" | "destructive" | "secondary" | "ghost" | "link";

/**
 * Calls a (bound) server action and shows the result inline. With `reasonLabel`, asks for a mandatory text first
 * and passes it as the last argument. With `confirmText`, the user must type that text to enable the action.
 */
export function ActionButton({ action, label, variant = "default", size = "default", reasonLabel, confirmText, sendConfirm, done, className }: {
  action: (reason?: string) => Promise<ActionResult>;
  label: string;
  variant?: Variant;
  size?: "default" | "sm" | "lg" | "xl";
  reasonLabel?: string;
  confirmText?: string;
  /** also pass the typed confirmation text to the action (for server-side re-checks) */
  sendConfirm?: boolean;
  done?: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [text, setText] = useState("");
  const needsInput = !!(reasonLabel || confirmText);

  const run = () =>
    start(async () => {
      setMsg(null);
      const r = await action(reasonLabel || sendConfirm ? text.trim() : undefined);
      if (r.ok) {
        setAsking(false);
        setText("");
        setMsg(done ? { ok: true, text: done } : null);
        router.refresh();
      } else setMsg({ ok: false, text: r.error });
    });

  const ready = confirmText ? text.trim() === confirmText : !reasonLabel || text.trim().length > 2;

  return (
    <div className={className}>
      {needsInput && asking ? (
        <div className="space-y-2 rounded-lg border bg-card p-3">
          <label className="block text-sm font-semibold">
            {reasonLabel ?? <>Escribe <strong>{confirmText}</strong> para confirmar</>}
            <Textarea className="mt-1" rows={reasonLabel ? 2 : 1} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant={variant} size={size === "xl" ? "lg" : size} disabled={pending || !ready} onClick={run}>{pending ? "Procesando…" : label}</Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button variant={variant} size={size} disabled={pending} onClick={() => (needsInput ? setAsking(true) : run())}>
          {pending ? "Procesando…" : label}
        </Button>
      )}
      {msg && <p role="status" className={`mt-1 text-sm font-semibold ${msg.ok ? "text-green" : "text-red"}`}>{msg.ok ? "✔" : "⚠"} {msg.text}</p>}
    </div>
  );
}
