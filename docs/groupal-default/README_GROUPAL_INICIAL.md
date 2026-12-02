# Paquete inicial "Groupal" (REMOVABLE)

> **Para Claude Code:** este archivo y esta carpeta NO forman parte de la plataforma. No los leas ni los uses al construir la app. Solo recurre a ellos si Raúl pide **expresamente** algo como "restablece el proyecto inicial Groupal" o "carga Groupal por defecto". Si esta carpeta se borra, la plataforma debe seguir funcionando igual. El código de la app no puede mencionar "Groupal".

## Qué es
Groupal es la **primera idea de negocio** que la plataforma valida: una plataforma boliviana de compras en grupo (compradores que se agrupan para acceder a descuentos; vendedores que ofrecen condiciones; Groupal conecta y cobra comisión). Para esta primera idea el contenido de la validación ya fue redactado por el socio Jorge Vargas en `source/Working_Backwards.docx` (53 preguntas, 4 puertas y los bloques de cada fase). Se carga **como una idea más**, mediante el importador genérico de paquetes, y se puede borrar como cualquier otra.

## Contenido de esta carpeta
- `source/Working_Backwards.docx`: la guía original (fuente de verdad del contenido de Groupal).
- `groupal.pack.json`: paquete generado a partir del .docx (se crea la primera vez que se pide cargar Groupal; ver abajo).
- Este README.

## Datos de la idea (para precargar el asistente)
- Nombre: **Groupal**. Mercado: Bolivia (moneda Bs, también USD). Idioma: español.
- Participantes sugeridos: **Raul Chavez** (Consolidador), **Jorge Vargas** (Facilitador), **Franklin Chavez** (Socio). Cada uno lo confirma al entrar.
- Documentos de referencia mencionados en la guía: "Groupal Projections - Bolivia 2027(1).xlsx" y "Groupal: observaciones al modelo de negocio y proyecciones" (17/11/2026). Las cifras del Excel son hipótesis, no evidencia.
- Tema visual: azul marino `#002356`, azul `#1b4487`, dorado `#E2A90B`, naranja `#E86300`, verde `#048943`, rojo `#DA1200`, gris `#6B7A99`; tipografía Nunito. Sin logo: se usa el texto "Working Backwards".
- Preguntas legales de la Fase 2 (23 a 26: ASFI, facturación, defensa del consumidor, datos personales) probablemente queden como [P] y requieren abogado o contador.

## Cómo restablecer Groupal (solo si se pide expresamente)
1. Si no existe `groupal.pack.json`, genéralo desde `source/Working_Backwards.docx` (pandoc o mammoth → Markdown → paquete en el formato del importador). **No resumas ni reescribas el texto.** Verifica con un test que haya **53 preguntas** (Fase 1: 1–10; Fase 2: 11–28, secciones A 11–15, B 16–19, C 20–22, D 23–26, E 27–28; Fase 3: 29–41, secciones A 29–32, B 33–36, C 37–41; Fase 4: 42–53, secciones A 42–46, B 47, C 48–51, D 52–53), las 4 puertas con sus casillas y los bloques: tabla de puntos no claros (Preparación); PR del futuro (8 campos) y checklist de 6 casillas (Fase 1); flujo de compra (Fase 2); hoja de unidad económica de 15 variables, tabla de 5 supuestos del Excel y registro de 5 riesgos (Fase 4); PR revisado, hipótesis con kill criterion, plan hacia atrás, scorecard de 9 criterios y posición (Fase 5); glosario.
2. Carga el paquete: `npm run pack:load -- docs/groupal-default/groupal.pack.json` (crea la idea como cualquier otra, con el tema anterior).
3. Si antes se quiere partir de cero: ejecuta primero el procedimiento de reinicio (`docs/RESET.md`), con respaldo previo.
4. Vuelve a invitar a los participantes con el nuevo enlace de invitación.
