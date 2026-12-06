// Answer & block validations (method rules). Pure: used by the wizard (live), the server (on submit) and the consolidator.
import { resolveBlock, type BlockType, type Method, type Tag } from "@/method/blueprint";

export type AnswerInput = { body: string; tag: Tag | null; evidence: string; pending_data: string; methods?: Method[] | string[] | null };
export type Check = { errors: string[]; warnings: string[] };

const NO_SOURCE = /^\s*(ninguna?|no|n\/?a|-+|\.+|sin fuente|no tengo|no hay|ning[uú]n[ao]?|nada|x)\s*\.?\s*$/i;
const PROJECTION = /(proyecci[oó]n|proyectad|modelo financiero|plan de negocio|business plan|forecast|presupuesto|estimaci[oó]n|excel|hoja de c[aá]lculo)/i;
// unit, currency or period right after (or before) a number
const UNIT = /^\s*(%|‰|x\b|veces|usd|us\$|\$|bs\.?|bob|eur|€|£|mxn|cop|clp|pen|ars|brl|k\b|mil\b|millones?|mm\b|m\b|kg|g\b|gr|t\b|ton|km|m2|m²|l\b|lts?|litros?|h\b|hrs?|horas?|min|minutos?|d[ií]as?|semanas?|mes(es)?|a[nñ]os?|\/|por|al|cada|clientes?|usuarios?|personas?|pedidos?|ventas?|unidades?|locales|empresas|tiendas|veces|puntos?|estrellas?|de\s+\d)/i;
const UNIT_BEFORE = /(usd|us\$|\$|bs\.?|eur|€|£)\s*$/i;

/** Numbers that carry no unit, currency or period. Years, list markers and phase numbers are ignored. */
export function numbersWithoutUnit(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const n = m[0], i = m.index!;
    const before = text.slice(Math.max(0, i - 8), i), after = text.slice(i + n.length, i + n.length + 20);
    if (/^(19|20)\d{2}$/.test(n)) continue; // year
    if (/^\s*[.)]\s/.test(after) && (i === 0 || /\n\s*$/.test(text.slice(0, i)))) continue; // "1. item"
    if (/(fase|paso|ronda|f)\s*$/i.test(before)) continue;
    if (n.length === 1 && !/[.,]/.test(n) && !/^\s*%/.test(after)) continue; // small counts like "3 socios" read fine
    if (UNIT.test(after) || UNIT_BEFORE.test(before)) continue;
    out.push(n);
  }
  return out;
}

export function validateAnswer(a: AnswerInput): Check {
  const errors: string[] = [], warnings: string[] = [];
  if (!a.body.trim()) errors.push("La respuesta no puede quedar vacía. Si no sabes, responde y etiqueta [P].");
  if (!a.tag) errors.push("Elige una etiqueta: [C], [H], [D] o [P].");
  if (a.tag === "C") {
    if (!a.evidence.trim() || NO_SOURCE.test(a.evidence)) errors.push("[C] Comprobado exige una fuente real (no “ninguna”).");
    else if (PROJECTION.test(a.evidence))
      errors.push("Una proyección o modelo financiero no comprueba nada: etiqueta [H] y escribe el modelo como fuente.");
  }
  if ((a.tag === "H" || a.tag === "P") && !a.pending_data.trim())
    errors.push(`${a.tag === "H" ? "[H] Hipótesis" : "[P] Pendiente"} exige escribir el dato pendiente (qué hay que averiguar).`);
  if ((a.tag === "H" || a.tag === "P") && !a.methods?.length)
    errors.push("Elige al menos un medio para obtener el dato (encuesta, entrevista, research con IA…).");
  const bare = numbersWithoutUnit(a.body);
  if (bare.length) warnings.push(`Cifra sin unidad, moneda o período: ${bare.slice(0, 3).join(", ")}.`);
  return { errors, warnings };
}

export type BlockData = { fields?: Record<string, string>; rows?: Record<string, string>[]; checklist?: boolean[] };

export function validateBlock(type: BlockType, data: BlockData | null | undefined, config?: Record<string, unknown> | null): Check {
  const spec = resolveBlock(type, config), errors: string[] = [], warnings: string[] = [];
  if (spec.kind === "fields") {
    const missing = spec.fields!.filter((f) => !String(data?.fields?.[f.key] ?? "").trim()).map((f) => f.label);
    if (missing.length) errors.push(`${spec.label}: completa ${missing.join(", ")}.`);
    if (spec.checklist && (data?.checklist?.filter(Boolean).length ?? 0) < spec.checklist.length)
      errors.push(`${spec.label}: repasa y marca toda la checklist.`);
  } else {
    // a row counts once the person wrote something beyond the prefilled cells
    const prefilled = (i: number) => spec.rows[i] ?? {};
    const rows = (data?.rows ?? []).filter((r, i) => spec.columns!.some((c) => String(r[c.key] ?? "").trim() && r[c.key] !== prefilled(i)[c.key]));
    if (rows.length < (spec.minRows ?? 1)) errors.push(`${spec.label}: completa al menos ${spec.minRows ?? 1} filas.`);
    const incomplete = rows.filter((r) => spec.columns!.some((c) => !String(r[c.key] ?? "").trim()));
    if (incomplete.length) warnings.push(`${spec.label}: hay ${incomplete.length} fila(s) con celdas vacías (usa “no sé” si aplica).`);
    if (type === "scorecard") {
      const high = rows.filter((r) => ["4", "5"].includes(r.score) && !String(r.evidence ?? "").trim());
      if (high.length) errors.push("Scorecard: sin evidencia no hay puntaje alto (4 o 5). Baja el puntaje o agrega la evidencia.");
    }
    if (type === "hypotheses" && rows.some((r) => !String(r.kill ?? "").trim()))
      errors.push("Cada hipótesis necesita su kill criterion.");
  }
  return { errors, warnings };
}

/** A task is done only with what was found (result) and something anyone can check (evidence). */
export function taskDoneError(t: { result_summary?: string | null; evidence_url?: string | null; evidence_path?: string | null }): string | null {
  if (!t.result_summary?.trim()) return "Para marcarla hecha escribe el resultado: qué encontraste.";
  if (!(t.evidence_url || t.evidence_path)) return "Para marcarla hecha agrega un enlace o archivo como evidencia.";
  return null;
}
