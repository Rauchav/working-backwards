# Guía de puesta en marcha: de cero a la plataforma publicada y probada

Tiempo estimado: 2 a 3 horas de tu parte, en 1 o 2 días. Cada paso termina con una **comprobación**. Siglas: GitHub (alojamiento de código), Vercel (publicación web), Supabase (base de datos y acceso), SMTP (envío de correos), RLS (seguridad por filas), API (interfaz de programación), OTP (código de un solo uso).

## A. Antes de empezar (15 min)
1. La plataforma es **genérica**: sirve para validar cualquier idea. La primera que vas a validar es Groupal, pero se ingresa como cualquier otra (el contenido ya redactado por Jorge está en un paquete removable: `docs/groupal-default/`).
2. Roles sugeridos para esa primera idea: **Raul Chavez = Consolidador (administrador)**, **Jorge Vargas = Facilitador**, **Franklin Chavez = Socio**. Cada uno elige su rol al entrar.
3. Fechas tentativas de Preparación y Fases 1 a 5 (1 semana por fase es lo habitual: 2 a 3 h de trabajo individual + reunión de 90 min). Las confirmas tú en la app.

## B. Cuentas y claves (45 min)
1. **Carpeta del proyecto.** Tu carpeta `working-backwards` ya contiene `PROMPT_INICIO.md`, esta guía, `docs/spec/` (manual e inputs) y `docs/groupal-default/` (paquete inicial removable). No se usa logo: la plataforma lleva el texto "Working Backwards". *Comprobación:* `ls -R` los muestra.
2. **Computador.** Instala Node.js 20 o superior, Git y Claude Code.
3. **GitHub.** Crea un repositorio **Private** llamado `working-backwards`. *Comprobación:* aparece vacío.
4. **Supabase.** supabase.com → New project; región cercana a tus socios (p. ej. São Paulo); guarda la contraseña de la base en un gestor de contraseñas. Luego:
   - Authentication → Providers: deja **Email** activo. Deja el registro abierto: el control de acceso lo hace la app con el código de la idea y tu aprobación.
   - Authentication → SMTP Settings: conecta un SMTP propio (se recomienda Resend, plan gratuito); si no, los correos de acceso llegan con retraso o no llegan.
   - Project Settings → API: copia **Project URL**, **anon key** y **service_role key** (esta última es secreta).
5. **Resend** (resend.com): crea cuenta y una API key. Con dominio propio, verifícalo para enviar desde `avisos@tudominio`; si no, usa el remitente de pruebas y avisa a los socios que revisen spam.
6. **Anthropic.** console.anthropic.com → API Keys → crear `working-backwards`. Billing: carga un saldo pequeño (p. ej. US$10) y **fija un límite mensual**. Una consolidación completa debería costar entre centavos y pocos dólares (compruébalo en la consola tras tu primera corrida real).
7. **Vercel.** vercel.com → iniciar sesión con GitHub. No importes aún.
8. Guarda todas las claves en un gestor de contraseñas. **Nunca las pegues en un chat ni en el código.**

## C. Construcción con Claude Code (varias sesiones)
1. En la terminal: `cd working-backwards` → `claude`.
2. Escribe: *Lee PROMPT_INICIO.md y sigue sus instrucciones.* Te mostrará **un plan corto**: revísalo y responde "ok" o ajusta.
3. Trabajará por 10 hitos. Después de cada uno, ejecuta `npm run dev` (http://localhost:3000) y prueba lo que cambió.
4. Cuando te pida claves, crea tú el archivo `.env.local` con los valores de la sección B (`OWNER_EMAILS` = solo tu correo (quien puede crear ideas; los socios de cada idea NO van aquí: entran con el enlace de invitación y eligen su rol); `CRON_SECRET` = una cadena larga que inventes; `EMAIL_DRY_RUN=true` mientras pruebas). Comprueba que `.env.local` esté en `.gitignore`.
5. Pídele que aplique las migraciones a Supabase (`supabase db push`) o que te dé el SQL para pegarlo en Supabase → SQL Editor.
6. Prueba con `npm run seed:demo` y `AI_MOCK=1` (sin gastar API). *Comprobación:* ves una idea de prueba con 3 participantes ficticios, la matriz, las tareas y la puerta.
7. Pídele que haga `git push` al repositorio privado.

## D. Publicación (20 min)
1. Vercel → Add New → Project → importa `working-backwards`.
2. En Environment Variables pega las variables del `.env.example` con valores reales (en `NEXT_PUBLIC_APP_URL` pon la URL que Vercel te dé; si aún no la sabes, despliega, cópiala y vuelve a desplegar). Deja `EMAIL_DRY_RUN=true` hasta terminar las pruebas. Deploy.
3. **Cron diario** (recordatorios): Claude Code habrá creado `vercel.json`; confirma en Vercel → Settings → Cron Jobs que aparece.
4. Supabase → Authentication → URL Configuration: **Site URL** = tu URL de Vercel y en **Redirect URLs** agrega `https://TU-URL/**`. Sin esto los enlaces de acceso fallan.
5. *Comprobación:* abre tu URL en el celular y recibes el correo de acceso.

## E. Prueba completa con los 3 roles (antes de invitar a nadie) (1 a 2 h)
Objetivo: recorrer toda la experiencia como Consolidador, Facilitador y Socio, y luego dejar todo en cero.
1. **Prepara 3 correos.** Con Gmail puedes usar alias que llegan a tu misma bandeja: `tunombre+consolidador@gmail.com`, `tunombre+facilitador@gmail.com`, `tunombre+socio@gmail.com`. Usa 3 perfiles de navegador o ventanas privadas distintas, una por rol.
2. **Crea una idea de prueba.** Entra con tu correo de propietario → **+ Nueva idea de negocio** → marca **"Es una prueba"**. Invéntale un nombre y completa los bloques (puede ser breve o "no sé" en la mayoría).
3. **Revisa y aprueba** la vista previa que genera Claude. Se genera el enlace de invitación.
4. **Onboarding de cada rol** (en su ventana): entra por el enlace, escribe datos, elige rol, mira el método y el minitest, acepta el calendario y pulsa "Me comprometo". Aprueba los ingresos desde el Consolidador.
5. **Recorre una fase completa:** los 3 responden y envían (usa el botón "Rellenar con respuestas de ejemplo" si quieres acelerar) → Consolidador pulsa **Consolidar con Claude** y **Publicar matriz** → Facilitador abre el **modo reunión** → los 3 votan la puerta → Consolidador cierra la fase.
6. **Verifica lo importante:** (a) un socio no ve las respuestas de otro antes de publicar; (b) la fase 2 no abre hasta cerrar la puerta 1; (c) un Socio no puede publicar ni cerrar; (d) cada rol ve su tarjeta "¿Qué hago ahora?" con instrucciones distintas.
7. **Reinicia todo.** Zona de pruebas → **Eliminar ideas de prueba** (escribe "ELIMINAR PRUEBAS"), o pídele a Claude Code: *"Lee docs/RESET.md y ejecuta el reinicio completo con respaldo"*. Debe ejecutar primero `npm run reset:data -- --dry-run` (solo cuenta), luego `--backup --all` tras escribir "BORRAR TODO". Se conservan el esquema, el código y tu cuenta de propietario. *Comprobación:* "Mis ideas" queda vacío.
8. Cuando estés conforme, cambia `EMAIL_DRY_RUN` a `false` en Vercel y vuelve a desplegar.

## F. Primer uso real: Groupal (30 min, solo tú)
1. Entra con tu correo de propietario. "Mis ideas" está vacío. Tienes dos opciones:
   - **Cargar el paquete de Groupal** (recomendado, porque Jorge ya redactó las 53 preguntas): pídele a Claude Code *"Carga Groupal por defecto"* (leerá `docs/groupal-default/README_GROUPAL_INICIAL.md` y ejecutará el importador), o, si ya existe el archivo del paquete, usa **Cargar paquete** en el portal.
   - **Crearla con el asistente** y que Claude redacte la validación a partir de los inputs (ver `docs/spec/INPUTS_NUEVA_IDEA.md`).
2. Haz **tu onboarding**: datos (**Raul Chavez**), rol **Consolidador**, método, compromiso.
3. **Define los plazos**: Preparación y Fases 1 a 5 (entrega ≥48 h antes de cada reunión), enlace de videollamada y mínimo de participantes (3). Guarda.
4. Copia el **enlace de invitación** (`/unirse/CODIGO`).

## G. Qué le pides a cada socio
Envía a Jorge y Franklin este mensaje (ajústalo):
> Hola. Entra a este enlace: [ENLACE]. Te pedirá tu correo (recibirás un código). Luego completa tu onboarding: escribe tu nombre completo, elige tu rol (Jorge: **Facilitador**; Franklin: **Socio**), mira la explicación del método, acepta el calendario y pulsa "Me comprometo". Después responde solo lo de la fase abierta, **sin comentar tus respuestas con nadie hasta la reunión**.

Cuando entren, aparecen en tu panel como **pendientes**: apruébalos (botón ✔). *Comprobación:* los 3 muestran "Comprometido". Pulsa **Abrir Preparación**.

## H. Rutina de cada fase (la tarjeta "¿Qué hago ahora?" te guía)
El detalle por rol está en `docs/spec/MANUAL_POR_ROL.md` y dentro de la app.
1. **Todos** responden y envían antes de la fecha límite (≥48 h antes de la reunión).
2. **Tú (Consolidador):** **Recordar** a quien falte → **Consolidar con Claude** → revisas las casillas (alertas, etiquetas, estados, contradicciones, tareas, agenda) → **Publicar matriz**.
3. **Jorge (Facilitador)** revisa la agenda y conduce la reunión en **modo reunión**; **todos** leen la matriz antes.
4. En la reunión: diferencias (dato o decisión), tareas con responsable y fecha, y **votación de la puerta**.
5. **Tú** cierras la fase (o abres una ronda corta), exportas el acta y envías el resumen. **Franklin y Jorge** ejecutan sus tareas y suben la evidencia.
6. Repite hasta la Fase 5; en la reunión final se registra GO / AJUSTAR / NO-GO y el plan de 7 días.

## I. Para validar otra idea de negocio más adelante
1. Propietario → **Mis ideas → + Nueva idea de negocio**.
2. Responde los 6 bloques (primero: "¿Cómo se llamará el negocio?"); sube Excel o planes de referencia.
3. Claude redacta la validación completa **solo para esa idea**; revisa la vista previa, edita y aprueba.
4. Publica y comparte el nuevo enlace de invitación. Cada idea tiene sus propios participantes, fechas y datos, aislados de las demás. Al terminar, puedes exportarla como paquete.

## J. Restablecer el proyecto inicial (Groupal) si algún día hace falta
Dile a Claude Code exactamente: *"Restablece el proyecto inicial Groupal"*. Solo entonces leerá `docs/groupal-default/README_GROUPAL_INICIAL.md`, hará respaldo, reiniciará los datos si lo pides y volverá a cargar el paquete.

## K. Cuidados
- **Confidencialidad:** repositorio privado; aprueba solo a quien reconoces; rota el código de invitación si se filtra. Los textos que se analizan se envían a la API de Anthropic: si algún socio no está de acuerdo, el agente se desactiva y la consolidación es manual.
- **Respaldo:** exporta el acta y la matriz (CSV/PDF) al cerrar cada fase; haz respaldo antes de cualquier reinicio.
- **Revisión profesional:** las preguntas legales y tributarias requieren abogado o contador; la app las registra pero no las responde.
- **Problemas de acceso:** si un correo no llega, revisa spam y el SMTP en Supabase; si el enlace falla, revisa Site URL y Redirect URLs.
