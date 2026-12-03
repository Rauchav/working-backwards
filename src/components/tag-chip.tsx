import { TAGS, type Tag } from "@/method/blueprint";
import { cn } from "@/lib/utils";

/** Colored chip that also carries text (never color alone). */
export function TagChip({ tag, long }: { tag: Tag | null | undefined; long?: boolean }) {
  if (!tag) return <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-bold">sin etiqueta</span>;
  return (
    <span className={cn("inline-block rounded px-1.5 py-0.5 text-xs font-extrabold", TAGS[tag].className)} title={TAGS[tag].label}>
      {TAGS[tag].short}{long ? ` ${TAGS[tag].label}` : ""}
    </span>
  );
}
