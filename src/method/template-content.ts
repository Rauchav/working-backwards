// Deterministic validation content built from the blueprint + brief, without AI.
// Used by AI_MOCK mode, the demo seed and as the Builder agent's fallback. Generic for any idea.
import { PHASES, BLOCK_TYPES } from "./blueprint";
import type { Brief } from "./brief";
import { isUnknown } from "./brief";
import type { PackContent } from "./pack";

type Q = [section: string, prompt: string, why: string, good: string, bad: string];

const QUESTIONS: Record<number, Q[]> = {
  0: [
    ["Dudas sobre los documentos", "¿Qué parte de la descripción de {N} no te queda clara?", "Si no entendemos lo mismo, discutiremos cosas distintas.", "“No está claro si {N} cobra al comprador, al vendedor o a ambos.”", "“Todo claro.” (sin revisar los documentos)"],
    ["Dudas sobre los documentos", "¿Qué cifra de los documentos de referencia te genera dudas y por qué?", "Las cifras dudosas se convierten en hipótesis a validar.", "“El costo de adquisición de 2 USD por cliente parece bajo para el canal propuesto.” [H]", "“Los números están bien.”"],
    ["Dudas sobre los documentos", "¿Qué falta en los documentos para poder evaluar {N}?", "Lo que falta se asigna a una fase o a una tarea.", "“No hay información de competidores en la ciudad inicial.” [P]", "“Nada.”"],
    ["Dudas sobre los documentos", "¿En qué fase debería resolverse cada duda que anotaste?", "El Consolidador unifica la lista y asigna cada punto a una fase.", "“Precio → Fase 2; tamaño de mercado → Fase 3.”", "“Las vemos después.”"],
  ],
  1: [
    ["Cliente", "¿Quién es exactamente el cliente objetivo de {N}? Describe a una persona o empresa concreta.", "Un cliente difuso produce una propuesta difusa.", "“Dueñas de cafeterías independientes de 1 a 3 locales en la ciudad inicial.” [H]", "“Todo el mundo.”"],
    ["Cliente", "¿Cuántos clientes así existen en el mercado inicial? Indica la fuente.", "Saber si el segmento es suficiente antes de profundizar.", "“~1.200 locales según el registro municipal 2025.” [C] con enlace.", "“Muchísimos.” [C] sin fuente."],
    ["Cliente", "¿Qué hace hoy ese cliente para resolver su necesidad?", "La alternativa actual es tu verdadera competencia.", "“Lo resuelve por WhatsApp con 2 proveedores de confianza.” [H] entrevistas pendientes.", "“Nada, no hay solución.”"],
    ["Problema", "¿Cuál es el problema principal que {N} resuelve, en palabras del cliente?", "El comunicado de prensa se apoya en este problema.", "“Pierdo 4 horas por semana coordinando pedidos.” (cita de entrevista) [C]", "“Falta de digitalización del sector.”"],
    ["Problema", "¿Con qué frecuencia ocurre el problema y cuánto le cuesta al cliente (tiempo o dinero, con unidad y período)?", "Problemas raros o baratos no justifican pagar.", "“Semanal; ~200 USD/mes en mermas.” [H]", "“Ocurre mucho y cuesta caro.”"],
    ["Problema", "¿Qué evidencia tenemos de que el problema es real?", "Distingue lo comprobado de lo que creemos.", "“8 de 10 entrevistados lo mencionaron sin preguntarles.” [C]", "“Es obvio.”"],
    ["Propuesta de valor", "Escribe la propuesta de valor de {N} en una sola frase.", "Es el acuerdo central de la puerta de esta fase.", "“{N} te ahorra X porque Y, sin Z.” [D]", "Un párrafo con cinco beneficios."],
    ["Propuesta de valor", "¿Por qué el cliente elegiría {N} en vez de su alternativa actual?", "Sin una razón fuerte no hay cambio de hábito.", "“Porque es más barato y llega el mismo día.” [H]", "“Porque es mejor.”"],
    ["Propuesta de valor", "¿Qué NO hará {N} (lo que queda fuera de la propuesta)?", "Decir que no enfoca la oferta.", "“No haremos entregas fuera de la ciudad el primer año.” [D]", "“Haremos de todo.”"],
    ["Otros lados del modelo", "Si el modelo tiene más de un lado (por ejemplo, quien vende u opera), ¿qué gana cada lado al participar?", "En modelos de varios lados todos deben ganar.", "“El vendedor gana clientes nuevos sin costo fijo.” [H]", "No aplica (sin explicar por qué)."],
  ],
  2: [
    ["Modelo y oferta", "¿Qué oferta concreta lanzará {N} primero (producto, servicio o categorías)?", "Empezar acotado reduce riesgo.", "“Solo 2 categorías: A y B.” [D]", "“Todo el catálogo.”"],
    ["Modelo y oferta", "¿Cómo gana dinero {N} y quién paga?", "Base de la unidad económica de la Fase 4.", "“Comisión del 12 % por transacción, la paga el vendedor.” [D]", "“Con publicidad y más.”"],
    ["Modelo y oferta", "¿Cuál es el precio o la tarifa inicial, con moneda y período?", "Toda cifra lleva unidad, moneda y período.", "“9 USD/mes por usuario.” [H] fuente: comparativa de 3 competidores.", "“Barato.”"],
    ["Modelo y oferta", "¿Qué condiciones comerciales aplican (mínimos, permanencia, descuentos)?", "Las condiciones cambian la conversión y el flujo de caja.", "“Sin permanencia; mínimo de compra 20 USD.” [D]", "“Las normales.”"],
    ["Operación de punta a punta", "Describe el recorrido completo de un cliente con {N}, del descubrimiento a la posventa.", "Completa el flujo de punta a punta de esta fase.", "“Ve un anuncio → se registra → pide → paga → recibe → califica.”", "“Se registra y compra.”"],
    ["Operación de punta a punta", "¿Qué pasa si algo sale mal en el paso más crítico?", "Los procesos se diseñan para el caso malo.", "“Si el pedido llega tarde, se reembolsa el envío en 24 h.” [D]", "“No debería fallar.”"],
    ["Operación de punta a punta", "¿Qué partes de la operación hará {N} y cuáles tercerizará?", "Define costos y capacidades necesarias.", "“Tercerizamos la entrega con un operador logístico.” [D]", "“Lo hacemos todo nosotros.” sin evaluar."],
    ["Pago, entrega y posventa", "¿Cómo pagará el cliente y cuándo recibe el dinero {N}?", "El ciclo de caja define necesidad de capital.", "“Tarjeta y transferencia; liquidación a 48 h.” [H]", "“Pagan.”"],
    ["Pago, entrega y posventa", "¿Cómo se entrega el producto o servicio y en qué plazo?", "La entrega es parte de la propuesta de valor.", "“En 24 h dentro de la zona A.” [H]", "“Rápido.”"],
    ["Pago, entrega y posventa", "¿Cómo se atienden reclamos, devoluciones y soporte?", "La posventa construye la recurrencia.", "“Soporte por chat de 9 a 18 h; devoluciones en 7 días.” [D]", "“Por WhatsApp cuando haya tiempo.”"],
    ["Regulación y cumplimiento", "¿Qué permisos o licencias necesita {N} para operar en el mercado inicial?", "Lo regulado puede bloquear el lanzamiento.", "“Licencia municipal de funcionamiento; consulta con abogado pendiente.” [P]", "“Ninguno.” sin verificar."],
    ["Regulación y cumplimiento", "¿Qué obligaciones tributarias y de facturación aplican?", "Impactan precio y margen.", "“Pendiente de consultar con contador.” [P]", "Dejar vacío."],
    ["Regulación y cumplimiento", "¿Qué datos personales tratará {N} y cómo se protegen?", "Protección de datos y del consumidor.", "“Nombre, teléfono y dirección; consentimiento en el registro.” [D]", "“Los normales.”"],
    ["Regulación y cumplimiento", "¿Qué normas de protección al consumidor aplican (garantías, información, contratos)?", "Evita sanciones y reclamos.", "“Garantía legal de 6 meses; términos visibles antes de pagar.” [H]", "“No aplica.”"],
    ["Capacidades", "¿Qué capacidades ya tiene el equipo para operar {N}?", "Lo que ya existe reduce riesgo y capital.", "“Experiencia en ventas B2B (2 socios) y un desarrollador.” [C]", "“Todas.”"],
    ["Capacidades", "¿Qué capacidades faltan y cómo se conseguirán (contratar, aliarse, tercerizar)?", "Las brechas se convierten en tareas y costos.", "“Falta logística: alianza con operador X.” [H]", "“Ya veremos.”"],
  ],
  3: [
    ["Tamaño de mercado", "¿Cuál es el mercado total para el segmento y la zona acordados? Indica cifra, unidad, período y fuente.", "Solo el segmento ya acordado, no “todo el país”.", "“1.200 locales × 150 USD/mes = 2,2 M USD/año.” [H] fuente: registro municipal.", "“Un mercado de miles de millones.”"],
    ["Tamaño de mercado", "¿Qué parte de ese mercado puede alcanzar {N} con su canal y oferta actuales?", "El mercado alcanzable es más pequeño que el total.", "“~40 % del segmento usa el canal digital.” [H]", "“Todo.”"],
    ["Tamaño de mercado", "¿Qué parte puede capturar {N} en 12 a 18 meses? Explica el cálculo.", "Base del comunicado de prensa y del capital.", "“5 % del alcanzable = 24 clientes.” [H]", "“El 30 % del mercado.” sin cálculo."],
    ["Competencia", "¿Quiénes son los competidores directos de {N}? (nombres y enlaces)", "Saber contra quién se compite.", "“A (enlace), B (enlace).” [C]", "“No hay competencia.”"],
    ["Competencia", "¿Cuáles son las alternativas indirectas (hacerlo uno mismo, no hacer nada, otra categoría)?", "A menudo la alternativa real es no hacer nada.", "“Hoja de cálculo propia.” [H]", "Dejar vacío."],
    ["Competencia", "¿En qué será {N} claramente mejor y en qué será peor que la competencia?", "Honestidad sobre las desventajas.", "“Mejor en rapidez; peor en variedad.” [H]", "“Mejor en todo.”"],
    ["Competencia", "¿Qué tan fácil es que un competidor copie la propuesta de {N}?", "Define la defensa a mediano plazo.", "“Fácil de copiar; la ventaja es la red de proveedores.” [H]", "“Imposible de copiar.”"],
    ["Primeros clientes", "¿Cómo conseguirá {N} sus primeros 10 clientes? Nombra canales concretos.", "Los primeros clientes rara vez llegan solos.", "“Venta directa a 30 locales de la lista de contactos.” [D]", "“Con marketing digital.”"],
    ["Primeros clientes", "¿Cuánto costará conseguir cada cliente (costo de adquisición), con moneda?", "Se contrasta en la Fase 4.", "“~15 USD por cliente con anuncios locales.” [H]", "“Poco.”"],
    ["Primeros clientes", "Si el modelo tiene otro lado (vendedores, operadores), ¿cómo se consiguen los primeros de ese lado?", "En modelos de dos lados hay que arrancar ambos.", "“Acuerdo con 5 proveedores antes del lanzamiento.” [D]", "“Vendrán solos.”"],
    ["Recurrencia", "¿Con qué frecuencia volverá a comprar un cliente de {N}?", "La recurrencia define el valor del cliente.", "“Semanal.” [H] fuente: entrevistas.", "“Siempre.”"],
    ["Recurrencia", "¿Qué hará {N} para que el cliente vuelva y recomiende?", "Retener es más barato que adquirir.", "“Programa de referidos con 1 mes gratis.” [D]", "“Dar buen servicio.”"],
  ],
  4: [
    ["Unidad económica", "¿Cuánto gana {N} por cada venta después de costos variables (margen de contribución), con moneda?", "Si cada venta pierde dinero, crecer empeora el problema.", "“4,2 USD por pedido.” [H] fuente: hoja de unidad económica.", "“Positivo.”"],
    ["Unidad económica", "¿Cuántas ventas por mes se necesitan para cubrir los costos fijos (punto de equilibrio)?", "Indica si la meta es alcanzable.", "“1.900 pedidos/mes.” [H]", "“Pocas.”"],
    ["Unidad económica", "¿Cuánto vale un cliente a lo largo de su vida frente a lo que cuesta conseguirlo?", "Relación valor del cliente / costo de adquisición.", "“Valor 120 USD vs costo 15 USD.” [H]", "“Vale mucho.”"],
    ["Supuestos del modelo financiero", "¿Cuáles son los 3 supuestos del modelo financiero que más mueven el resultado?", "Ahí hay que concentrar la validación.", "“Conversión, ticket y frecuencia.” [H]", "“Todos importan.”"],
    ["Supuestos del modelo financiero", "¿Qué supuesto del modelo te parece menos realista y por qué?", "Contrastar el modelo con la realidad.", "“Una conversión del 8 % es alta frente al 2 % típico del sector.” [H] fuente.", "“Todo está bien.”"],
    ["Supuestos del modelo financiero", "¿Qué pasa con el resultado si el supuesto principal es la mitad de lo esperado?", "Prueba de estrés del modelo.", "“El equilibrio pasa del mes 10 al 22.” [H]", "“No pasará.”"],
    ["Capital", "¿Cuánto capital se necesita para llegar al primer hito y para qué, con moneda?", "Capital por hito, no un número global.", "“30.000 USD para 6 meses: 60 % equipo, 40 % marketing.” [H]", "“Lo que se pueda.”"],
    ["Capital", "¿De dónde vendrá ese capital y en qué condiciones?", "Define la viabilidad financiera.", "“Aporte de socios 50 %, préstamo 50 %.” [D]", "“De inversionistas.” sin nombres."],
    ["Riesgos", "¿Cuál es el riesgo que más te preocupa de {N} y cómo se mitiga?", "Alimenta el registro de riesgos.", "“Dependencia de un proveedor; buscar un segundo.” [H]", "“No hay riesgos.”"],
    ["Riesgos", "¿Qué tendría que pasar para que {N} fracase en el primer año?", "Pensar el fracaso por adelantado (pre-mortem).", "“Que la recompra sea mensual y no semanal.” [H]", "“Nada.”"],
  ],
  5: [
    ["Decisión", "¿Qué aprendimos en estas fases que cambió tu visión de {N}?", "Prepara el comunicado revisado y la decisión.", "“El cliente real es otro segmento del que pensábamos.”", "“Nada cambió.”"],
    ["Decisión", "¿Qué condición tendría que cumplirse para que tu decisión cambie?", "Hace explícita la regla de decisión.", "“Si 10 clientes pagan el piloto, paso de AJUSTAR a GO.” [D]", "“Ninguna.”"],
    ["Decisión", "¿Qué harías en los próximos 7 días si la decisión es GO o AJUSTAR?", "La decisión termina en acción concreta.", "“Cerrar 3 pilotos y definir el proveedor logístico.” [D]", "“Seguir trabajando.”"],
  ],
};

const GATES: Record<number, string[]> = {
  1: [
    "Cliente objetivo acordado.",
    "Problema principal acordado, en palabras del cliente.",
    "Propuesta de valor en una frase acordada.",
    "Comunicado de prensa consolidado v1 aprobado.",
    "Puntos no claros asignados a una fase o tarea.",
  ],
  2: [
    "Oferta inicial y modelo de ingresos acordados.",
    "Flujo de punta a punta acordado, incluyendo qué pasa si algo sale mal.",
    "Pago, entrega y posventa definidos.",
    "Temas legales y tributarios asignados a un responsable con fecha.",
    "Capacidades faltantes identificadas con plan.",
  ],
  3: [
    "Tamaño de mercado (total, alcanzable, capturable) acordado para el segmento y la zona.",
    "Competidores y alternativas mapeados.",
    "Plan para los primeros clientes de cada lado acordado.",
    "Supuesto de recurrencia acordado como hipótesis a validar.",
  ],
  4: [
    "Hoja de unidad económica revisada (modelo vs validado).",
    "Supuestos críticos identificados con plan de validación.",
    "Capital por hito estimado.",
    "Registro de 5 riesgos con responsable.",
  ],
};

const fill = (s: string, name: string) => s.replaceAll("{N}", name);

export function buildTemplateContent(brief: Brief): PackContent {
  const name = brief.name?.trim() || "el negocio";
  const unitRows = (brief.unit_variables ?? "")
    .split("\n").map((s) => s.trim()).filter((s) => s && !isUnknown(s));
  const glossary = (brief.glossary ?? "")
    .split("\n").map((l) => l.split(":")).filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join(":").trim())
    .map((p) => ({ term: p[0].trim(), definition: p.slice(1).join(":").trim() }));

  return {
    phases: PHASES.map((p) => ({ phase_number: p.number, title: p.title, objective: p.objective, sections: p.sections })),
    questions: Object.entries(QUESTIONS).flatMap(([n, qs]) =>
      qs.map(([section, prompt, why, good, bad], i) => ({
        phase_number: Number(n),
        section,
        code: `F${n}.${i + 1}`,
        prompt: fill(prompt, name),
        why: fill(why, name),
        good_example: fill(good, name),
        bad_example: fill(bad, name),
      })),
    ),
    gate_items: Object.entries(GATES).flatMap(([n, items]) => items.map((text) => ({ phase_number: Number(n), text }))),
    blocks: PHASES.flatMap((p) =>
      p.blocks.map((t) => ({
        phase_number: p.number,
        block_type: t,
        title: t === "press_release" && p.number === 5 ? `Comunicado de prensa revisado de ${name}` :
          t === "press_release" ? `Comunicado de prensa de ${name}` : BLOCK_TYPES[t].label,
        instructions: BLOCK_TYPES[t].description,
        config: t === "unit_economics" && unitRows.length ? { rows: unitRows } : {},
      })),
    ),
    glossary: [
      { term: "PR/FAQ", definition: "Comunicado de prensa (Press Release) y preguntas frecuentes: el documento central de Working Backwards." },
      { term: "Kill criterion", definition: "Resultado que, si ocurre, obliga a ajustar o detener la idea." },
      { term: "Puerta", definition: "Lista de acuerdos que todos deben aceptar para cerrar una fase." },
      ...glossary,
    ],
  };
}
