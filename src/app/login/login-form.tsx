"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next")?.startsWith("/") ? params.get("next")! : "/";
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    setBusy(false);
    if (error) return setError("No pudimos enviar el correo. Revisa la dirección e inténtalo de nuevo.");
    setSent(true);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await createClient().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
    setBusy(false);
    if (error) return setError("Código incorrecto o vencido. Pide uno nuevo.");
    router.replace(next);
    router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center gap-6 px-4">
      <Logo className="text-center text-3xl" />
      <Card>
        <CardHeader>
          <CardTitle>{sent ? "Revisa tu correo" : "Entrar"}</CardTitle>
          <CardDescription>
            {sent
              ? `Te enviamos un enlace y un código a ${email}. Pulsa el enlace o escribe el código aquí. Si no llega, revisa spam.`
              : "Escribe tu correo. Te enviaremos un código de un solo uso (no hay contraseña)."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!sent ? (
            <form onSubmit={sendCode} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Correo</Label>
                <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <Button type="submit" variant="gold" size="xl" disabled={busy}>
                {busy ? "Enviando…" : "Enviarme el código"}
              </Button>
            </form>
          ) : (
            <form onSubmit={verify} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="code">Código</Label>
                <Input id="code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
              <Button type="submit" variant="gold" size="xl" disabled={busy}>
                {busy ? "Verificando…" : "Entrar"}
              </Button>
              <Button type="button" variant="link" onClick={() => setSent(false)}>
                Usar otro correo
              </Button>
            </form>
          )}
          {error && <p role="alert" className="mt-4 text-sm font-semibold text-red">⚠ {error}</p>}
        </CardContent>
      </Card>
    </main>
  );
}
