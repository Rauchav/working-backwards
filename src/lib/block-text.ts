// Plain-text rendering of a block response (minutes, Word, CSV). Uses the block's effective labels.
import { resolveBlock, type BlockType } from "@/method/blueprint";
import type { BlockData } from "@/lib/validation";

export function blockLines(type: BlockType, config: Record<string, unknown> | null | undefined, data: BlockData | null | undefined): string[] {
  const spec = resolveBlock(type, config);
  if (!data) return ["(sin respuesta)"];
  if (spec.kind === "fields") {
    return spec.fields!.map((f) => `${f.label}: ${String(data.fields?.[f.key] ?? "").trim() || "—"}`);
  }
  const rows = (data.rows ?? []).filter((r) => spec.columns!.some((c) => String(r[c.key] ?? "").trim()));
  if (!rows.length) return ["(sin respuesta)"];
  return rows.map((r) => spec.columns!.map((c) => `${c.label}: ${String(r[c.key] ?? "").trim() || "—"}`).join(" · "));
}
