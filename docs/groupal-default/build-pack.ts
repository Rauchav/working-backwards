// Generates docs/groupal-default/groupal.pack.json from source/Working_Backwards.docx WITHOUT rewriting its text.
// Usage: npx tsx docs/groupal-default/build-pack.ts
// Every string is copied from the document's raw text (mammoth). Only structure is added (which field goes where).
// The only transformation is LaTeX → plain text in the two formulas of the unit-economics sheet.
// Part of the removable package: the platform never imports this file.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import mammoth from "mammoth";
import { parsePack } from "../../src/method/pack";

const DIR = join(process.cwd(), "docs/groupal-default");

export async function rawText() {
  const { value } = await mammoth.extractRawText({ path: join(DIR, "source/Working_Backwards.docx") });
  return value;
}

export function buildPack(raw: string) {
  const L = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const at = (text: string, from = 0) => {
    const i = L.indexOf(text, from);
    if (i < 0) throw new Error(`Ancla no encontrada: "${text}"`);
    return i;
  };
  const startsAt = (prefix: string, from = 0) => {
    const i = L.findIndex((l, k) => k >= from && l.startsWith(prefix));
    if (i < 0) throw new Error(`Ancla no encontrada: "${prefix}…"`);
    return i;
  };
  const checkboxesAfter = (i: number) => {
    const out: string[] = [];
    for (let k = i + 1; L[k]?.startsWith("☐"); k++) out.push(L[k].replace(/^☐\s*/, ""));
    return out;
  };
  /** n cells per row after a header made of `headers` (table read row by row). */
  const tableRows = (headers: string[], from: number, rows: number) => {
    const h = at(headers[0], from);
    headers.forEach((x, j) => { if (L[h + j] !== x) throw new Error(`Encabezado inesperado: ${L[h + j]} ≠ ${x}`); });
    return Array.from({ length: rows }, (_, r) => L.slice(h + headers.length + r * headers.length, h + headers.length + (r + 1) * headers.length));
  };
  const latex = (s: string) =>
    s.replace(/\\frac\{((?:\\text\{[^}]*\}|[^{}])*)\}\{((?:\\text\{[^}]*\}|[^{}])*)\}/g, "($1) / ($2)").replace(/\\text\{([^}]*)\}/g, "$1");

  // ── phases ──
  const H = {
    0: "Preparación · Lo que no queda claro de los documentos originales",
    1: "Fase 1 · Cliente, problema y propuesta de valor",
    2: "Fase 2 · Modelo, oferta, vendedores y operación",
    3: "Fase 3 · Mercado, competencia y crecimiento",
    4: "Fase 4 · Economics, capital y riesgos",
    5: "Fase 5 · Hipótesis, validación y decisión",
  } as const;
  const hi = Object.fromEntries(Object.entries(H).map(([n, t]) => [n, at(t)])) as Record<number, number>;
  const objective = (n: number) => (n === 0 ? `${L[hi[0] + 1]}\n\n${L[hi[0] + 2]}` : L[hi[n] + 1]);

  // ── questions (numbered 1..53, sequential; consolidation tables repeat numbers and are skipped) ──
  const questions: { phase_number: number; section: string; code: string; prompt: string; why: string; good_example: string; bad_example: string }[] = [];
  const sectionsByPhase: Record<number, string[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [] };
  let phase = 0, section = "Preguntas", sectionNote = "", next = 1;
  for (let k = 0; k < L.length; k++) {
    const line = L[k];
    const p = Object.entries(hi).find(([, i]) => i === k);
    if (p) { phase = Number(p[0]); section = "Preguntas"; sectionNote = ""; continue; }
    const sec = line.match(/^([A-E]\. [^.]+)\.?(?:\s+(.*))?$/);
    if (sec && phase >= 2 && phase <= 4) { section = sec[1]; sectionNote = sec[2] ?? ""; continue; }
    if (line === String(next) && L[k + 1]?.endsWith("?")) {
      questions.push({ phase_number: phase, section, code: String(next), prompt: L[k + 1], why: sectionNote, good_example: "", bad_example: "" });
      if (!sectionsByPhase[phase].includes(section)) sectionsByPhase[phase].push(section);
      next++;
    }
  }

  // ── gates ──
  const gate_items = [1, 2, 3, 4].flatMap((n) => checkboxesAfter(startsAt(`Puerta ${n}.`)).map((text) => ({ phase_number: n, text })));

  // ── blocks ──
  const prTable = tableRows(["Elemento del PR", "Qué debemos responder"], hi[1], 8);
  const prFieldsStart = at("Mi PR del futuro", hi[1]);
  const prFields = L.slice(prFieldsStart + 1, prFieldsStart + 9).map((l) => l.replace(/:$/, ""));
  const prChecklist = checkboxesAfter(at("Revisa tu PR antes de seguir", hi[1]));
  const ueHeaders = ["Variable (por pedido completado, salvo indicación)", "Según el Excel", "Validado", "Fuente de lo validado"];
  const ueStart = at(ueHeaders[0], hi[4]) + ueHeaders.length;
  const ueRows = L.slice(ueStart, ueStart + 15);
  const formulas = L.slice(ueStart + 15, ueStart + 17).map(latex);
  const ueIntro = L[startsAt("Hoja de unidad económica.", hi[4])];
  const asIntro = L[startsAt("Anota los 5 supuestos del Excel", hi[4])];
  const rkIntro = L[startsAt("Registro de riesgos.", hi[4])];
  // Empty cells are not emitted in the raw text: "Mi respuesta", "Puntaje" and "Evidencia" are empty in the source.
  const bwHeader = at("Mi respuesta", hi[5]) + 1;
  const backwards = Array.from({ length: 5 }, (_, r) => L.slice(bwHeader + r * 2, bwHeader + r * 2 + 2));
  const scoreStart = at("Evidencia que lo respalda", hi[5]) + 1;
  const scoreRows = Array.from({ length: 9 }, (_, r) => L.slice(scoreStart + r * 3, scoreStart + r * 3 + 3));
  const posStart = at("5.5 Mi posición antes de la reunión final");
  const posFields = L.slice(posStart + 1, posStart + 5).map((l) => l.replace(/:$/, ""));
  const prRevStart = at("5.1 PR revisado");
  const hypStart = at("5.2 Hipótesis críticas y kill criteria");
  const bwStart = at("5.3 Trabajar hacia atrás");
  const scStart = at("5.4 Scorecard individual");
  const flowStart = at("2.1 El flujo de compra de punta a punta");

  const col = (key: string, label: string, type: "text" | "textarea" | "select" = "textarea", options?: string[]) => ({ key, label, type, ...(options ? { options } : {}) });
  const field = (label: string, i: number) => col(`f${i + 1}`, label);
  const levels = ["alto", "medio", "bajo"];

  const blocks = [
    {
      phase_number: 0, block_type: "unclear_points", title: "Lo que no queda claro de los documentos originales",
      instructions: `${L[hi[0] + 1]}\n\n${L[hi[0] + 2]}`,
      // Decided by the owner (2026-12-04): no "Documento y sección" nor "Fase en que se resuelve" columns;
      // the phase of each point is proposed at consolidation and confirmed by the Consolidator.
      config: { columns: [col("unclear", "Qué no queda claro"), col("why", "Por qué importa para la decisión")], minRows: 1, maxRows: 40 },
    },
    {
      phase_number: 1, block_type: "press_release", title: "PR del futuro",
      instructions: `${L[at("1.1 PR del futuro") + 1]}\n\n${prTable.map(([a, b]) => `${a}: ${b}`).join("\n")}`,
      config: { fields: prFields.map(field), checklist: prChecklist },
    },
    {
      phase_number: 2, block_type: "e2e_flow", title: "El flujo de compra de punta a punta",
      instructions: L[flowStart + 1],
      config: { columns: [col("flow", "El flujo de compra de punta a punta")], minRows: 1, maxRows: 1 },
    },
    {
      phase_number: 4, block_type: "unit_economics", title: "Hoja de unidad económica",
      instructions: `${ueIntro}\n\n${formulas.join("\n")}`,
      config: { columns: [col("variable", ueHeaders[0], "text"), col("model", ueHeaders[1], "text"), col("validated", ueHeaders[2], "text"), col("source", ueHeaders[3], "text")], rows: ueRows, minRows: 15, maxRows: 15 },
    },
    {
      phase_number: 4, block_type: "assumptions", title: "Contraste del Excel",
      instructions: asIntro,
      config: { columns: [col("assumption", "Supuesto del Excel", "text"), col("value", "Valor en el Excel", "text"), col("evidence", "¿Hay evidencia? (sí / no)", "select", ["sí", "no"]), col("how", "Cómo lo validaríamos")], minRows: 5, maxRows: 5 },
    },
    {
      phase_number: 4, block_type: "risk_register", title: "Registro de riesgos",
      instructions: rkIntro,
      config: { columns: [col("risk", "Riesgo"), col("probability", "Probabilidad", "select", levels), col("impact", "Impacto", "select", levels), col("signal", "Señal temprana de que está ocurriendo"), col("mitigation", "Cómo lo mitigaríamos")], minRows: 5, maxRows: 5 },
    },
    {
      phase_number: 5, block_type: "press_release", title: "PR revisado",
      instructions: L[prRevStart + 1],
      config: { fields: L.slice(prRevStart + 2, prRevStart + 4).map((l) => l.replace(/:$/, "")).map(field), checklist: [] },
    },
    {
      phase_number: 5, block_type: "hypotheses", title: "Hipótesis críticas y kill criteria",
      instructions: L[hypStart + 1],
      config: { columns: [col("hypothesis", "Hipótesis"), col("why", "Por qué es indispensable"), col("test", "Experimento o evidencia"), col("go", "Criterio para seguir"), col("kill", "Kill criterion"), col("owner", "Responsable y fecha propuestos", "text")], minRows: 3, maxRows: 5 },
    },
    {
      phase_number: 5, block_type: "backwards_plan", title: "Trabajar hacia atrás",
      instructions: L[bwStart + 1],
      config: { columns: [col("when", "Horizonte", "text"), col("question", "Pregunta a responder", "text"), col("answer", "Mi respuesta")], rows: backwards.map(([when, question]) => ({ when, question })), minRows: 5, maxRows: 5 },
    },
    {
      phase_number: 5, block_type: "scorecard", title: "Scorecard individual",
      instructions: L[scStart + 1],
      config: {
        columns: [col("criterion", "Criterio", "text"), col("what", "Qué evalúa", "text"), col("origin", "Fase de origen", "text"), col("score", "Puntaje (1–5 o N/E)", "select", ["1", "2", "3", "4", "5", "N/E"]), col("evidence", "Evidencia que lo respalda")],
        rows: scoreRows.map(([criterion, what, origin]) => ({ criterion, what, origin })), minRows: 9, maxRows: 9,
      },
    },
    {
      phase_number: 5, block_type: "position", title: "Mi posición antes de la reunión final",
      instructions: "",
      config: { fields: posFields.map((label, i) => (i === 0 ? col("decision", label, "select", ["GO", "AJUSTAR", "NO-GO"]) : field(label, i))) },
    },
  ];

  // ── glossary ──
  const g0 = at("Significado", at("Glosario y referencias")) + 1;
  const gEnd = startsAt("Referencias internas:", g0);
  const glossary = [];
  for (let k = g0; k + 1 < gEnd; k += 2) glossary.push({ term: L[k], definition: L[k + 1] });

  // ── brief (for the idea's context; copied from the document + the package README) ──
  const actors = tableRows(["Actor", "Función dentro del modelo"], 0, 3).map(([a, b]) => `${a}: ${b}`).join("\n");
  const fixedStart = at("Se evalúa en esta guía") + 1;
  const evaluated = [L[fixedStart + 1], L[fixedStart + 3], L[fixedStart + 5], L[fixedStart + 6]].join("\n");
  const brief = {
    name: "Groupal",
    one_liner: L[at("El modelo base de GROUPAL") + 1],
    business_type: "Marketplace de dos lados",
    fixed_model: [L[fixedStart], L[fixedStart + 2], L[fixedStart + 4]].join("\n"),
    to_evaluate: evaluated,
    actors,
    market: "Bolivia",
    currency: "Bs (también USD)",
    language: "Español",
    references: L[startsAt("Referencias internas:")],
    participants: "3",
    consolidator: "Raul Chavez",
    facilitator: "Jorge Vargas",
    phase_weeks: "1",
    pr_horizon: "12 a 18 meses",
  };

  return {
    format: "working-backwards.pack" as const,
    schema_version: 1 as const,
    venture: { name: "Groupal", brief, theme: { primary: "#002356", accent: "#E2A90B", font: "Nunito" } },
    content: {
      phases: [0, 1, 2, 3, 4, 5].map((n) => ({
        phase_number: n,
        title: H[n as keyof typeof H],
        objective: objective(n),
        sections: n === 0 ? ["Lo que no queda claro de los documentos originales"] : n === 5 ? ["5.1 PR revisado", "5.2 Hipótesis críticas y kill criteria", "5.3 Trabajar hacia atrás", "5.4 Scorecard individual", "5.5 Mi posición antes de la reunión final"] : sectionsByPhase[n],
      })),
      questions,
      gate_items,
      blocks,
      glossary,
    },
  };
}

async function main() {
  const pack = buildPack(await rawText());
  const r = parsePack(pack);
  if (!r.ok) throw new Error("Paquete inválido:\n" + r.errors.join("\n"));
  writeFileSync(join(DIR, "groupal.pack.json"), JSON.stringify(pack, null, 2) + "\n");
  console.log(`✔ groupal.pack.json: ${pack.content.questions.length} preguntas, ${pack.content.gate_items.length} casillas de puerta, ${pack.content.blocks.length} bloques, ${pack.content.glossary.length} términos.`);
}
if (process.argv[1]?.endsWith("build-pack.ts")) main().catch((e) => { console.error("✖", e.message); process.exit(1); });
