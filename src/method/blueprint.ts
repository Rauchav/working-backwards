// The fixed skeleton of the Working Backwards method. Identical for every idea.
// Nothing here may mention a concrete business: idea-specific content is data (see pack.ts).

export type Tag = "C" | "H" | "D" | "P";
export type Role = "consolidator" | "facilitator" | "partner";
export type BlockType =
  | "unclear_points"
  | "press_release"
  | "e2e_flow"
  | "unit_economics"
  | "assumptions"
  | "risk_register"
  | "hypotheses"
  | "backwards_plan"
  | "scorecard"
  | "position";

export const TAGS: Record<Tag, { label: string; short: string; className: string; help: string; good: string; bad: string }> = {
  C: {
    label: "Comprobado",
    short: "[C]",
    className: "bg-green/15 text-green ring-1 ring-inset ring-green/30",
    help: "Tiene una fuente real que cualquiera puede revisar (estudio, entrevista registrada, dato oficial, venta real).",
    good: "“42 de 60 encuestados pagan hoy por este servicio” — Fuente: encuesta propia, 10/03, hoja enlazada.",
    bad: "“El mercado es enorme” — Fuente: ninguna.",
  },
  H: {
    label: "Hipótesis",
    short: "[H]",
    className: "bg-blue/15 text-blue ring-1 ring-inset ring-blue/30",
    help: "Lo crees, pero no está probado. Las cifras de proyecciones o del modelo financiero siempre son hipótesis.",
    good: "“Ticket promedio de 25 USD por pedido (mensual)” — Fuente: modelo financiero v2. Dato pendiente: validar con 10 clientes.",
    bad: "“Ticket de 25” etiquetado [C] porque está en el Excel.",
  },
  D: {
    label: "Decisión",
    short: "[D]",
    className: "bg-orange/15 text-orange ring-1 ring-inset ring-orange/30",
    help: "Es una elección que el equipo puede tomar, no algo que se averigua.",
    good: "“Empezamos solo en una ciudad durante los primeros 6 meses.”",
    bad: "“Los clientes prefieren pagar con tarjeta” (eso se averigua: es [H] o [C]).",
  },
  P: {
    label: "Pendiente",
    short: "[P]",
    className: "bg-white/5 text-muted-foreground ring-1 ring-inset ring-white/10",
    help: "Hoy no lo sabes. Es una respuesta válida y honesta: escribe qué dato falta.",
    good: "“No sé qué permisos se necesitan.” Dato pendiente: consultar a un abogado.",
    bad: "Dejar la casilla vacía o inventar una cifra.",
  },
};

export const ROLES: Record<Role, { label: string; unique: boolean; does: string[]; doesNot: string[] }> = {
  consolidator: {
    label: "Consolidador",
    unique: true,
    does: [
      "Administra la idea: define plazos y aprueba a quienes piden ingresar.",
      "Responde las preguntas como todos.",
      "Dispara la consolidación con Claude, revisa la propuesta y publica la matriz.",
      "Registra acuerdos, crea tareas y cierra cada fase.",
    ],
    doesNot: ["No cambia respuestas individuales.", "No vota por otros."],
  },
  facilitator: {
    label: "Facilitador",
    unique: true,
    does: [
      "Responde las preguntas como todos.",
      "Conduce la reunión con agenda y temporizador.",
      "En cada diferencia pregunta: ¿es un dato que se averigua o una decisión que debemos tomar?",
      "Verifica que cada tarea tenga responsable y fecha.",
    ],
    doesNot: ["No decide por el grupo: conduce y registra."],
  },
  partner: {
    label: "Socio",
    unique: false,
    does: ["Responde las preguntas solo y a tiempo.", "Vota la puerta de cada fase.", "Ejecuta sus tareas y sube la evidencia."],
    doesNot: ["No publica la matriz ni cierra fases."],
  },
};

export type AgendaItem = { key: string; label: string; minutes: number };

export const AGENDA_90: AgendaItem[] = [
  { key: "lectura", label: "Lectura de la matriz en silencio", minutes: 15 },
  { key: "disputa", label: "Clasificación en disputa: ¿decisión o dato?", minutes: 10 },
  { key: "diferencias", label: "Diferencias: ¿dato o decisión?", minutes: 35 },
  { key: "nadie_sabe", label: "“Nadie sabe”: tareas con responsable y fecha", minutes: 15 },
  { key: "puerta", label: "Puerta: votación de acuerdos", minutes: 15 },
];

export const AGENDA_FINAL: AgendaItem[] = [
  { key: "regla", label: "Regla de decisión", minutes: 10 },
  { key: "lectura", label: "Lectura", minutes: 20 },
  { key: "comunicado", label: "Comunicado final", minutes: 25 },
  { key: "hipotesis", label: "Hipótesis críticas", minutes: 30 },
  { key: "scorecard", label: "Scorecard", minutes: 25 },
  { key: "decision", label: "Decisión y plan de 7 días", minutes: 40 },
];

export type PhaseSpec = {
  number: number;
  title: string;
  short: string;
  objective: string;
  sections: string[];
  questionRange: [number, number];
  blocks: BlockType[];
  hasGate: boolean;
  agenda: AgendaItem[];
};

export const PHASES: PhaseSpec[] = [
  {
    number: 0,
    title: "Preparación",
    short: "Preparación",
    objective: "Anotar lo que no queda claro de los documentos de la idea y asignar cada punto a una fase.",
    sections: ["Dudas sobre los documentos"],
    questionRange: [0, 8],
    blocks: ["unclear_points"],
    hasGate: false,
    agenda: AGENDA_90,
  },
  {
    number: 1,
    title: "Fase 1 · Cliente, problema y propuesta de valor",
    short: "Cliente y problema",
    objective: "Acordar el cliente objetivo, el problema y la propuesta de valor (lado comprador y lado vendedor si aplica).",
    sections: ["Cliente", "Problema", "Propuesta de valor", "Otros lados del modelo"],
    questionRange: [8, 12],
    blocks: ["press_release"],
    hasGate: true,
    agenda: AGENDA_90,
  },
  {
    number: 2,
    title: "Fase 2 · Modelo, oferta y operación",
    short: "Modelo y operación",
    objective:
      "Definir el modelo, la oferta y la operación de punta a punta (pago, entrega, posventa), la regulación y las capacidades necesarias.",
    sections: ["Modelo y oferta", "Operación de punta a punta", "Pago, entrega y posventa", "Regulación y cumplimiento", "Capacidades"],
    questionRange: [15, 20],
    blocks: ["e2e_flow"],
    hasGate: true,
    agenda: AGENDA_90,
  },
  {
    number: 3,
    title: "Fase 3 · Mercado, competencia y crecimiento",
    short: "Mercado y crecimiento",
    objective:
      "Dimensionar el mercado del segmento acordado, entender la competencia y cómo conseguir los primeros clientes y su recurrencia.",
    sections: ["Tamaño de mercado", "Competencia", "Primeros clientes", "Recurrencia"],
    questionRange: [12, 15],
    blocks: [],
    hasGate: true,
    agenda: AGENDA_90,
  },
  {
    number: 4,
    title: "Fase 4 · Economía, capital y riesgos",
    short: "Economía y riesgos",
    objective:
      "Contrastar la unidad económica y los supuestos del modelo financiero, estimar el capital por hito y registrar los riesgos.",
    sections: ["Unidad económica", "Supuestos del modelo financiero", "Capital", "Riesgos"],
    questionRange: [10, 14],
    blocks: ["unit_economics", "assumptions", "risk_register"],
    hasGate: true,
    agenda: AGENDA_90,
  },
  {
    number: 5,
    title: "Fase 5 · Hipótesis y decisión",
    short: "Decisión",
    objective:
      "Definir las hipótesis críticas con kill criterion, el plan hacia atrás y el scorecard, y tomar la decisión GO / AJUSTAR / NO-GO.",
    sections: ["Comunicado revisado", "Hipótesis críticas", "Plan hacia atrás", "Scorecard", "Decisión"],
    questionRange: [0, 6],
    blocks: ["press_release", "hypotheses", "backwards_plan", "scorecard", "position"],
    hasGate: false,
    agenda: AGENDA_FINAL,
  },
];

export const phaseSpec = (n: number) => PHASES[n];
export const DECISIONS = ["GO", "AJUSTAR", "NO-GO"] as const;
export type Decision = (typeof DECISIONS)[number];

// ───────── blocks ─────────
export type FieldSpec = { key: string; label: string; type: "text" | "textarea" | "number" | "select"; options?: string[]; help?: string };
export type BlockSpec = {
  label: string;
  description: string;
  kind: "fields" | "table";
  fields?: FieldSpec[];
  columns?: FieldSpec[];
  minRows?: number;
  maxRows?: number;
  /** labels prefilled in the first column (overridable by content config.rows) */
  defaultRows?: string[];
  checklist?: string[];
};

const SCORE_OPTIONS = ["1", "2", "3", "4", "5", "N/E"];

export const BLOCK_TYPES: Record<BlockType, BlockSpec> = {
  unclear_points: {
    label: "Puntos no claros",
    description: "Anota todo lo que no te queda claro, falta o no te convence de la información compartida sobre la idea. Una fila por punto. Al consolidar, Claude propone en qué fase se resuelve cada punto y el Consolidador lo confirma.",
    kind: "table",
    columns: [
      { key: "unclear", label: "Qué no queda claro", type: "textarea" },
      { key: "why", label: "Por qué importa para la decisión", type: "textarea" },
    ],
    minRows: 1,
    maxRows: 30,
  },
  press_release: {
    label: "Comunicado de prensa del futuro",
    description: "Escribe, en una página, la noticia del lanzamiento como si ya hubiera ocurrido. En lenguaje del cliente.",
    kind: "fields",
    fields: [
      { key: "headline", label: "Titular", type: "text", help: "Nombre del negocio + qué ofrece al cliente, en una línea." },
      { key: "subheadline", label: "Subtítulo", type: "text", help: "Para quién es y cuál es el beneficio principal." },
      { key: "problem", label: "El problema", type: "textarea", help: "Qué le duele hoy al cliente, en sus palabras." },
      { key: "solution", label: "La solución", type: "textarea", help: "Cómo lo resuelve, sin jerga técnica." },
      { key: "leader_quote", label: "Cita de quien lidera", type: "textarea" },
      { key: "how_it_works", label: "Cómo funciona", type: "textarea", help: "Los pasos que vive el cliente." },
      { key: "customer_quote", label: "Cita de un cliente", type: "textarea", help: "Una cita creíble de un cliente típico." },
      { key: "call_to_action", label: "Cómo empezar", type: "text" },
    ],
    checklist: [
      "Cabe en una página.",
      "Está escrito en el lenguaje del cliente, sin jerga.",
      "Dice claramente qué problema resuelve y para quién.",
      "La cita del cliente suena creíble.",
      "No inventa cifras: lo que no se sabe queda como hipótesis.",
    ],
  },
  e2e_flow: {
    label: "Flujo de punta a punta",
    description: "Cada paso desde que el cliente descubre la oferta hasta la posventa. Incluye qué pasa si algo sale mal.",
    kind: "table",
    columns: [
      { key: "step", label: "Paso", type: "text" },
      { key: "actor", label: "Quién lo hace", type: "text" },
      { key: "what", label: "Qué pasa", type: "textarea" },
      { key: "if_wrong", label: "Qué pasa si sale mal", type: "textarea" },
    ],
    minRows: 3,
    maxRows: 20,
    defaultRows: ["Descubrimiento", "Compra", "Pago", "Entrega", "Posventa"],
  },
  unit_economics: {
    label: "Hoja de unidad económica",
    description: "Cada variable con su unidad, lo que dice el modelo financiero y lo que está validado.",
    kind: "table",
    columns: [
      { key: "variable", label: "Variable", type: "text" },
      { key: "unit", label: "Unidad / moneda / período", type: "text" },
      { key: "model", label: "Según el modelo financiero", type: "text" },
      { key: "validated", label: "Validado", type: "text" },
      { key: "source", label: "Fuente", type: "text" },
    ],
    minRows: 3,
    maxRows: 25,
    defaultRows: ["Precio o ticket promedio", "Margen bruto", "Costos variables por venta", "Costo de adquisición de cliente", "Costos fijos mensuales"],
  },
  assumptions: {
    label: "Tabla de supuestos",
    description: "Los supuestos que más mueven el resultado y cómo validarlos.",
    kind: "table",
    columns: [
      { key: "assumption", label: "Supuesto", type: "text" },
      { key: "value", label: "Valor en el modelo", type: "text" },
      { key: "impact", label: "Impacto", type: "select", options: ["Alto", "Medio", "Bajo"] },
      { key: "how", label: "Cómo validarlo", type: "textarea" },
    ],
    minRows: 3,
    maxRows: 15,
  },
  risk_register: {
    label: "Registro de riesgos",
    description: "Los 5 riesgos principales, su probabilidad, impacto y mitigación.",
    kind: "table",
    columns: [
      { key: "risk", label: "Riesgo", type: "text" },
      { key: "probability", label: "Probabilidad (1-5)", type: "select", options: ["1", "2", "3", "4", "5"] },
      { key: "impact", label: "Impacto (1-5)", type: "select", options: ["1", "2", "3", "4", "5"] },
      { key: "mitigation", label: "Mitigación", type: "textarea" },
      { key: "owner", label: "Responsable", type: "text" },
    ],
    minRows: 5,
    maxRows: 10,
  },
  hypotheses: {
    label: "Hipótesis críticas con kill criterion",
    description: "De 3 a 5 hipótesis que, si son falsas, hunden la idea. El kill criterion es el resultado que obliga a ajustar o detener.",
    kind: "table",
    columns: [
      { key: "hypothesis", label: "Hipótesis", type: "textarea" },
      { key: "test", label: "Cómo la probamos", type: "textarea" },
      { key: "kill", label: "Kill criterion", type: "textarea" },
      { key: "date", label: "Fecha límite", type: "text" },
    ],
    minRows: 3,
    maxRows: 5,
  },
  backwards_plan: {
    label: "Plan hacia atrás",
    description: "Desde el mes 12 hacia los próximos 7 días: qué debe ser cierto en cada momento.",
    kind: "table",
    columns: [
      { key: "when", label: "Momento", type: "text" },
      { key: "milestone", label: "Hito", type: "textarea" },
      { key: "must_be_true", label: "Qué debe ser cierto", type: "textarea" },
    ],
    minRows: 4,
    maxRows: 10,
    defaultRows: ["Mes 12", "Mes 6", "Mes 3", "Mes 1", "Día 30", "Próximos 7 días"],
  },
  scorecard: {
    label: "Scorecard individual",
    description: "Puntúa cada criterio de 1 a 5, o N/E si no hay evidencia. Sin evidencia no hay puntaje alto (4 o 5).",
    kind: "table",
    columns: [
      { key: "criterion", label: "Criterio", type: "text" },
      { key: "score", label: "Puntaje", type: "select", options: SCORE_OPTIONS },
      { key: "evidence", label: "Evidencia", type: "textarea" },
    ],
    minRows: 3,
    maxRows: 15,
    defaultRows: [
      "El problema es real y frecuente",
      "El cliente está dispuesto a pagar",
      "La operación es viable",
      "Hay un camino claro a los primeros clientes",
      "La unidad económica funciona",
      "El capital necesario es alcanzable",
      "Los riesgos son manejables",
    ],
  },
  position: {
    label: "Tu posición",
    description: "Tu decisión individual antes de la reunión final.",
    kind: "fields",
    fields: [
      { key: "decision", label: "Decisión", type: "select", options: [...DECISIONS] },
      { key: "why", label: "Por qué", type: "textarea" },
      { key: "conditions", label: "Condiciones o ajustes necesarios", type: "textarea" },
    ],
  },
};

// ───────── method rules, onboarding ─────────
export const GOLDEN_RULES = [
  "Responde solo, sin comentar tus respuestas con los demás hasta la reunión. Que pensemos distinto es lo que se busca.",
  "Responde todas las preguntas. “Pendiente [P]” es una respuesta válida y honesta; un casillero vacío no.",
  "Etiqueta cada respuesta: [C] Comprobado, [H] Hipótesis, [D] Decisión, [P] Pendiente.",
  "No inventes cifras. Toda cifra lleva unidad, moneda y período. Las cifras de proyecciones son [H] con su fuente.",
  "Entrega al menos 48 horas antes de la reunión.",
  "No adelantes fases: lo que se acuerde en la reunión puede cambiar tus respuestas siguientes.",
];

export const COMMITMENTS = [
  "Seguiré el método paso a paso.",
  "Responderé solo y sin ver a los demás.",
  "No inventaré cifras: usaré [P] cuando no sepa.",
  "Cumpliré las fechas.",
  "Cumpliré mis tareas de rol.",
];

export const METHOD_SLIDES = [
  {
    title: "1. Empezamos por el final: el comunicado de prensa",
    body: "Working Backwards (PR/FAQ) parte de imaginar el lanzamiento: escribimos la noticia del futuro y las preguntas difíciles. Si no podemos escribirla con claridad, la idea aún no está clara.",
  },
  {
    title: "2. Fases y puertas",
    body: "Preparación y 5 fases en orden estricto. Cada fase termina en una puerta: una lista de acuerdos que todos deben aceptar. La fase siguiente queda con candado hasta cerrar la puerta.",
  },
  {
    title: "3. Respuestas ciegas",
    body: "Cada uno responde solo. Nadie ve las respuestas de los demás hasta que se publica la matriz. Así salen a la luz las diferencias reales.",
  },
  {
    title: "4. Las 4 etiquetas",
    body: "[C] Comprobado (tiene fuente), [H] Hipótesis (lo creo), [D] Decisión (lo elegimos), [P] Pendiente (no lo sé). Etiquetar bien es la mitad del método.",
  },
  {
    title: "5. Consolidación: Coinciden, Difieren, Nadie sabe",
    body: "Al comparar respuestas, cada pregunta queda como Coinciden, Difieren o Nadie sabe. Las diferencias se discuten en la reunión: ¿es un dato que se averigua o una decisión que tomamos?",
  },
];

export const QUIZ = [
  {
    q: "El modelo financiero dice que el ticket promedio será 30 USD. ¿Cómo lo etiquetas?",
    options: ["[C] Comprobado: está en el modelo", "[H] Hipótesis, con el modelo como fuente", "[D] Decisión"],
    answer: 1,
    why: "Las proyecciones son hipótesis aunque estén en un documento.",
  },
  {
    q: "No sabes qué permisos necesita el negocio. ¿Qué haces?",
    options: ["Dejo la pregunta vacía", "Escribo lo que me parece más probable como [C]", "Respondo [P] y anoto el dato pendiente"],
    answer: 2,
    why: "[P] es una respuesta honesta; vacío no se permite.",
  },
  {
    q: "“Empezaremos solo con un segmento de clientes durante 6 meses.” ¿Qué etiqueta lleva?",
    options: ["[D] Decisión", "[C] Comprobado", "[P] Pendiente"],
    answer: 0,
    why: "Es una elección del equipo, no algo que se averigua.",
  },
];

export const CONSOLIDATION_STATES = {
  coinciden: { label: "Coinciden", icon: "✔", className: "bg-green/15 text-green ring-1 ring-inset ring-green/30" },
  difieren: { label: "Difieren", icon: "≠", className: "bg-orange/15 text-orange ring-1 ring-inset ring-orange/30" },
  nadie_sabe: { label: "Nadie sabe", icon: "?", className: "bg-red/15 text-red ring-1 ring-inset ring-red/30" },
  incompleto: { label: "Incompleto", icon: "…", className: "bg-white/5 text-muted-foreground ring-1 ring-inset ring-white/10" },
} as const;
export type ConsolidationState = keyof typeof CONSOLIDATION_STATES;

export const MIN_HOURS_DELIVERY_BEFORE_MEETING = 48;

/**
 * A block's effective spec: the method's defaults overridden by the idea's own content (`config`):
 * fields, columns, checklist, rows (string = first column, object = several prefilled cells), minRows, maxRows.
 */
export type ResolvedBlock = BlockSpec & { rows: Record<string, string>[] };
export function resolveBlock(type: BlockType, config?: Record<string, unknown> | null): ResolvedBlock {
  const spec = BLOCK_TYPES[type];
  const c = config ?? {};
  const fieldList = (v: unknown): FieldSpec[] | undefined =>
    Array.isArray(v) && v.length
      ? v.filter((f) => f && typeof f.key === "string" && typeof f.label === "string")
          .map((f) => ({ key: f.key, label: f.label, type: f.type ?? "textarea", options: f.options, help: f.help }))
      : undefined;
  const fields = fieldList(c.fields) ?? spec.fields;
  const columns = fieldList(c.columns) ?? spec.columns;
  const first = columns?.[0]?.key ?? "label";
  const rawRows = Array.isArray(c.rows) ? c.rows : spec.defaultRows ?? [];
  return {
    ...spec,
    fields,
    columns,
    checklist: Array.isArray(c.checklist) ? (c.checklist as string[]) : spec.checklist,
    minRows: typeof c.minRows === "number" ? c.minRows : spec.minRows,
    maxRows: typeof c.maxRows === "number" ? c.maxRows : spec.maxRows,
    rows: rawRows.map((r) => (typeof r === "string" ? { [first]: r } : (r as Record<string, string>))),
  };
}

// ───────── how to obtain the missing evidence (closed list, so the final report can group by method) ─────────
/** Closed list of methods to obtain evidence. `days` = realistic time to get a result (used for tentative due dates). */
export const METHODS = {
  encuesta: { label: "Encuesta", help: "Preguntas cerradas a muchas personas del segmento.", days: 7 },
  entrevista: { label: "Entrevistas", help: "Conversación 1 a 1 con clientes o actores clave.", days: 7 },
  focus_group: { label: "Focus group", help: "Sesión guiada con un grupo pequeño del segmento.", days: 10 },
  research_ia: { label: "Research con IA", help: "Búsqueda y síntesis con IA; verificar las fuentes que cite.", days: 2 },
  investigacion: { label: "Investigación de fuentes públicas", help: "Estudios, datos oficiales, informes del sector, competencia.", days: 3 },
  experimento: { label: "Prueba piloto", help: "Landing, preventa, prueba de precio o piloto pequeño.", days: 14 },
  experto: { label: "Consulta a experto", help: "Abogado, contador o especialista del sector.", days: 5 },
  proveedor_cliente: { label: "Consulta a proveedor o cliente", help: "Pedir cotización, condiciones o confirmación directa a un proveedor o cliente.", days: 5 },
  datos_propios: { label: "Datos propios", help: "Ventas, analítica, contabilidad o registros del equipo.", days: 2 },
} as const;
export type Method = keyof typeof METHODS;
export const METHOD_KEYS = Object.keys(METHODS) as [Method, ...Method[]];
export const onlyMethods = (xs: unknown): Method[] =>
  Array.isArray(xs) ? [...new Set(xs.filter((x): x is Method => typeof x === "string" && x in METHODS))] : [];
