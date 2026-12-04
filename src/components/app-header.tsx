import Link from "next/link";
import { Logo } from "@/components/logo";

export function AppHeader({ email }: { email?: string | null }) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/75 backdrop-blur-md supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4">
        <Link href="/" aria-label="Inicio: mis ideas"><Logo /></Link>
        {email && (
          <form action="/auth/signout" method="post" className="flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{email}</span>
            <button className="rounded-md border px-2.5 py-1 font-medium text-foreground/90 transition-colors hover:bg-muted">Salir</button>
          </form>
        )}
      </div>
    </header>
  );
}
