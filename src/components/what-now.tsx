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
    <section aria-labelledby="what-now" className="rounded-2xl border border-gold/30 bg-gradient-to-b from-gold/[0.08] to-card p-6 shadow-[0_20px_60px_-30px_rgb(99_102_241/0.5)]">
      <p id="what-now" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue">¿Qué hago ahora?</p>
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
