// Inputs of the "Nueva idea de negocio" wizard (docs/spec/INPUTS_NUEVA_IDEA.md). 6 blocks.
import { z } from "zod";

export type BriefField = {
  key: string;
  label: string;
  required?: boolean;
  type: "text" | "textarea" | "select" | "number" | "date" | "list";
  options?: string[];
  placeholder?: string;
  help?: string;
};

export const BUSINESS_TYPES = [
  "Marketplace de dos lados",
  "Software por suscripción (SaaS)",
  "Comercio minorista",
  "Servicio profesional",
  "Producto físico propio",
  "Fintech (tecnología financiera)",
  "Educación",
  "Otro",
];

export const BRIEF_BLOCKS: { title: string; fields: BriefField[] }[] = [
  {
    title: "La idea",
    fields: [
      { key: "name", label: "¿Cómo se llamará el negocio?", required: true, type: "text", help: "Este nombre se usa en toda la plataforma." },
      { key: "one_liner", label: "Descripción en una frase", required: true, type: "textarea", placeholder: "Es una plataforma/servicio/producto que ___ para ___." },
      { key: "business_type", label: "Tipo de negocio", required: true, type: "select", options: BUSINESS_TYPES },
      { key: "business_type_other", label: "Si elegiste “Otro”, explica", type: "text" },
      { key: "fixed_model", label: "Modelo base que NO se discute", required: true, type: "textarea", help: "La esencia ya decidida que no se pone en duda." },
      { key: "to_evaluate", label: "Lo que SÍ se evalúa", required: true, type: "textarea", placeholder: "Qué segmento, qué ofertas primero, cuánto cobrar, cuánto capital…" },
      { key: "stage", label: "Estado actual", type: "select", options: ["Solo idea", "Prototipo", "Ya vende"] },
      { key: "stage_detail", label: "Si ya vende: cuánto y a quién", type: "text" },
    ],
  },
  {
    title: "Actores y mercado",
    fields: [
      { key: "actors", label: "Actores del modelo y su función", required: true, type: "textarea", placeholder: "Quién compra, quién vende, quién opera (1 a 3 actores)." },
      { key: "market", label: "País y ciudad(es) del mercado inicial", required: true, type: "text" },
      { key: "currency", label: "Moneda principal", required: true, type: "text", placeholder: "USD, EUR, Bs…" },
      { key: "language", label: "Idioma de los documentos", required: true, type: "text", placeholder: "Español" },
      { key: "target_customer", label: "Cliente objetivo que imaginas hoy", type: "textarea" },
      { key: "competitors", label: "Competidores y alternativas que conoces", type: "textarea" },
      { key: "pr_horizon", label: "Horizonte del comunicado de prensa", type: "text", placeholder: "12 a 18 meses" },
    ],
  },
  {
    title: "Negocio y números",
    fields: [
      { key: "revenue_model", label: "Cómo piensas ganar dinero y quién paga", type: "textarea" },
      { key: "unit_variables", label: "Variables de la hoja de unidad económica (una por línea)", type: "list", placeholder: "Ticket promedio\nMargen bruto\nCosto de adquisición de cliente" },
      { key: "references", label: "Datos clave de documentos de referencia", type: "textarea", help: "Pega lo esencial. Las cifras de proyecciones se tratan como hipótesis. Puedes subir archivos abajo." },
      { key: "capital", label: "Capital que crees necesitar y para qué", type: "textarea" },
    ],
  },
  {
    title: "Regulación y operación",
    fields: [
      { key: "regulation", label: "Sector regulado o permisos probables", type: "textarea" },
      { key: "operations", label: "Pagos, entrega o logística y posventa", type: "textarea" },
      { key: "capabilities", label: "Capacidades que tienes y las que faltan", type: "textarea" },
    ],
  },
  {
    title: "Participantes y calendario",
    fields: [
      { key: "participants", label: "Número de participantes", required: true, type: "number", help: "Mínimo 2, recomendado 3 a 5." },
      { key: "consolidator", label: "Quién será el Consolidador", required: true, type: "text" },
      { key: "facilitator", label: "Quién será el Facilitador", required: true, type: "text" },
      { key: "start_date", label: "Fecha de inicio", required: true, type: "date" },
      { key: "phase_weeks", label: "Duración por fase (semanas)", required: true, type: "number" },
      { key: "meeting_slot", label: "Día y hora habitual de reunión", required: true, type: "text", placeholder: "Jueves 19:00" },
      { key: "video_link", label: "Enlace de videollamada", type: "text" },
      { key: "ui_language", label: "Idioma de la interfaz", type: "text", placeholder: "Español" },
    ],
  },
  {
    title: "Identidad visual (opcional)",
    fields: [
      { key: "theme_primary", label: "Color principal (#RRGGBB)", type: "text" },
      { key: "theme_accent", label: "Color de acento (#RRGGBB)", type: "text" },
      { key: "theme_font", label: "Tipografía (Google Fonts)", type: "text" },
      { key: "glossary", label: "Términos del glosario (uno por línea: término: definición)", type: "list" },
    ],
  },
];

export const BRIEF_FIELDS = BRIEF_BLOCKS.flatMap((b) => b.fields);
export type Brief = Record<string, string>;

/** "no sé" is always allowed for required fields. */
export function missingRequired(brief: Brief, blockIndex?: number) {
  const fields = blockIndex === undefined ? BRIEF_FIELDS : BRIEF_BLOCKS[blockIndex].fields;
  return fields.filter((f) => f.required && !String(brief[f.key] ?? "").trim()).map((f) => f.label);
}

export const isUnknown = (v: unknown) => /^\s*no\s*s[eé]\s*\.?\s*$/i.test(String(v ?? "")) || !String(v ?? "").trim();

export const BriefSchema = z.record(z.string(), z.string().max(8000));
