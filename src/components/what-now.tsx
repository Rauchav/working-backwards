import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** "¿Qué hago ahora?" — the next concrete step, shown on every screen. */
export function WhatNow({ title, steps, action }: {
  title: string;
  steps?: string[];
  action?: { label: string; href: string };
}) {
  return (
    <section aria-labelledby="what-now" className="rounded-2xl border-2 border-gold bg-card p-5 shadow-sm">
      <p id="what-now" className="text-xs font-extrabold uppercase tracking-wide text-blue">¿Qué hago ahora?</p>
      <h2 className="mt-1 text-lg font-extrabold text-navy">{title}</h2>
      {steps && steps.length > 0 && (
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
          {steps.map((s) => <li key={s}>{s}</li>)}
        </ol>
      )}
      {action && (
        <Link href={action.href} className={cn(buttonVariants({ variant: "gold", size: "xl" }), "mt-4")}>
          {action.label}
        </Link>
      )}
    </section>
  );
}
