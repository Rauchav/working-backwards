import Link from "next/link";
import { Logo } from "@/components/logo";

export function AppHeader({ email }: { email?: string | null }) {
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label="Inicio"><Logo /></Link>
        {email && (
          <form action="/auth/signout" method="post" className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{email}</span>
            <button className="font-semibold text-blue underline-offset-4 hover:underline">Salir</button>
          </form>
        )}
      </div>
    </header>
  );
}
