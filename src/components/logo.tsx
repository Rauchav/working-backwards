import { cn } from "@/lib/utils";

/** Platform wordmark. Fixed: ideas never change the platform's look. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight leading-none text-foreground", className)}>
      <span aria-hidden className="grid size-6 place-items-center rounded-md bg-foreground text-[11px] font-bold text-background">WB</span>
      Working Backwards
    </span>
  );
}
