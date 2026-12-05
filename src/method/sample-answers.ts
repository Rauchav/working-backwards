// Varied example answers for test ideas: produce a mix of Coinciden / Difieren / Nadie sabe.
import { resolveBlock, type BlockType, type Method, type Tag } from "./blueprint";
import type { BlockData } from "@/lib/validation";

export function sampleAnswer(prompt: string, qIndex: number, person: number) {
  const short = prompt.length > 50 ? prompt.slice(0, 50) + "…" : prompt;
  switch (qIndex % 4) {
    case 0:
      return { body: "Empezamos con un solo segmento y una sola ciudad durante los primeros 6 meses.", tag: "D" as Tag, evidence: "", pending_data: "", methods: [] as Method[] };
    case 1:
      return {
        body: [`Creo que la respuesta a “${short}” es el segmento de pequeñas empresas.`, `Para “${short}” veo mejor apuntar a profesionales independientes.`, `En “${short}” priorizaría clientes corporativos medianos.`][person % 3],
        tag: "H" as Tag, evidence: "Intuición del equipo", pending_data: "Validar con 10 entrevistas a clientes", methods: (person % 2 ? ["entrevista"] : ["entrevista", "encuesta"]) as Method[],
      };
    case 2:
      return { body: "No lo sé todavía.", tag: "P" as Tag, evidence: "", pending_data: "Consultar con un especialista", methods: (person % 2 ? ["experto"] : ["research_ia"]) as Method[] };
    default:
      return person === 0
        ? { body: "Según 8 entrevistas registradas, el 75 % paga hoy por una alternativa.", tag: "C" as Tag, evidence: "Notas de entrevistas, carpeta compartida", pending_data: "", methods: [] as Method[] }
        : { body: `Estimo que la mitad de los clientes pagaría 20 USD al mes (participante ${person + 1}).`, tag: "H" as Tag, evidence: "Modelo financiero v1", pending_data: "Confirmar disposición a pagar", methods: ["experimento", "encuesta"] as Method[] };
  }
}

export function sampleBlock(type: BlockType, config: Record<string, unknown> | null, person: number): BlockData {
  const spec = resolveBlock(type, config);
  if (spec.kind === "fields") {
    return {
      fields: Object.fromEntries(spec.fields!.map((f) => [f.key, f.type === "select" ? f.options![person % f.options!.length] : `${f.label} de ejemplo (participante ${person + 1}).`])),
      checklist: spec.checklist?.map(() => true),
    };
  }
  const preset = spec.rows.slice(0, spec.maxRows);
  const n = Math.max(spec.minRows ?? 1, preset.length);
  return {
    rows: Array.from({ length: n }, (_, i) =>
      Object.fromEntries(spec.columns!.map((c) => [
        c.key,
        preset[i]?.[c.key] ? preset[i][c.key]
          : c.key === "score" ? String(((i + person) % 3) + 1)
          : c.type === "select" ? c.options![(i + person) % c.options!.length]
          : `${c.label} ${i + 1} (ejemplo)`,
      ])),
    ),
  };
}
