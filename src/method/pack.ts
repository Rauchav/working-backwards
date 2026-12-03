// Content pack (.pack.json): one idea's full validation content. Generic importer/exporter.
import { z } from "zod";
import { BLOCK_TYPES, type BlockType } from "./blueprint";

const phaseNumber = z.number().int().min(0).max(5);
const blockType = z.enum(Object.keys(BLOCK_TYPES) as [BlockType, ...BlockType[]]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const ThemeSchema = z.object({
  primary: hex.optional(),
  accent: hex.optional(),
  font: z.string().max(60).optional(),
  logoUrl: z.string().url().optional(),
});

export const ContentSchema = z.object({
  phases: z.array(z.object({
    phase_number: phaseNumber,
    title: z.string().min(1),
    objective: z.string().default(""),
    sections: z.array(z.string()).default([]),
  })),
  questions: z.array(z.object({
    phase_number: phaseNumber,
    section: z.string().default(""),
    code: z.string().optional(),
    prompt: z.string().min(3),
    why: z.string().default(""),
    good_example: z.string().default(""),
    bad_example: z.string().default(""),
  })).min(1),
  gate_items: z.array(z.object({ phase_number: phaseNumber, text: z.string().min(3) })).default([]),
  blocks: z.array(z.object({
    phase_number: phaseNumber,
    block_type: blockType,
    title: z.string().min(1),
    instructions: z.string().default(""),
    config: z.record(z.string(), z.unknown()).default({}),
  })).default([]),
  glossary: z.array(z.object({ term: z.string().min(1), definition: z.string().min(1) })).default([]),
});

export const PackSchema = z.object({
  format: z.literal("working-backwards.pack"),
  schema_version: z.literal(1),
  venture: z.object({
    name: z.string().min(1).max(120),
    brief: z.record(z.string(), z.unknown()).default({}),
    theme: ThemeSchema.default({}),
  }),
  content: ContentSchema,
});

export type Pack = z.infer<typeof PackSchema>;
export type PackContent = z.infer<typeof ContentSchema>;

/** Parse + cross-field checks. Returns readable Spanish errors. */
export function parsePack(input: unknown): { ok: true; pack: Pack } | { ok: false; errors: string[] } {
  const r = PackSchema.safeParse(input);
  if (!r.success) {
    return { ok: false, errors: r.error.issues.map((i) => `${i.path.join(".") || "(raíz)"}: ${i.message}`) };
  }
  const errors: string[] = [];
  const phases = new Set(r.data.content.phases.map((p) => p.phase_number));
  if (phases.size !== r.data.content.phases.length) errors.push("content.phases: hay números de fase repetidos.");
  for (let n = 0; n <= 5; n++) if (!phases.has(n)) errors.push(`content.phases: falta la fase ${n}.`);
  return errors.length ? { ok: false, errors } : { ok: true, pack: r.data };
}
