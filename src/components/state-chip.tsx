import { CONSOLIDATION_STATES, type ConsolidationState } from "@/method/blueprint";
import { cn } from "@/lib/utils";

/** Traffic-light chip: icon + text, never color alone. */
export function StateChip({ state }: { state: ConsolidationState }) {
  const s = CONSOLIDATION_STATES[state];
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-extrabold", s.className)}><span aria-hidden>{s.icon}</span>{s.label}</span>;
}
