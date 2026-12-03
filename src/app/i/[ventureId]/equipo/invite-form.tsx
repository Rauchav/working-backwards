"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { sendInvitations } from "./actions";

export function InviteForm({ ventureId }: { ventureId: string }) {
  const [emails, setEmails] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await sendInvitations(ventureId, emails);
          setMsg(r.ok ? { ok: true, text: "Invitaciones registradas (en ideas de prueba o con EMAIL_DRY_RUN se simulan)." } : { ok: false, text: r.error });
          if (r.ok) setEmails("");
        });
      }}
    >
      <Label htmlFor="emails">Invitar por correo (uno por línea)</Label>
      <Textarea id="emails" rows={3} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="socio@ejemplo.com" />
      <Button type="submit" variant="outline" disabled={pending || !emails.trim()}>{pending ? "Enviando…" : "Enviar invitaciones"}</Button>
      {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "text-green" : "text-red"}`}>{msg.text}</p>}
    </form>
  );
}
