# Working Backwards

Plataforma reutilizable para validar **cualquier idea de negocio** en equipo con el método Working Backwards (PR/FAQ): Preparación + 5 fases + 4 puertas + decisión final, respuestas ciegas, consolidación asistida por Claude y decisiones tomadas por las personas.

- **Stack:** Next.js 15 (App Router) + TypeScript + Tailwind 4 + shadcn/ui · Supabase (Postgres, Auth, Storage, RLS) · Anthropic SDK (solo servidor) · Resend · Recharts · Vercel (+ Cron).
- **Un solo estilo visual** (oscuro, definido en `src/app/globals.css`): ninguna idea cambia colores, tipografía ni logo de la plataforma.
- **El método es código** (`src/method/blueprint.ts`); **el contenido de cada idea es dato** (tablas `content_*`, versionado por idea). El código no menciona ningún negocio concreto.

## 1. Instalación local

Requisitos: Node.js 20+ y una cuenta de Supabase.

```bash
npm install
cp .env.example .env.local     # completa los valores (nunca los subas: .env* está en .gitignore)
npm run db:push                # aplica supabase/migrations/ a tu proyecto (usa SUPABASE_DB_PASSWORD)
npm run dev                    # http://localhost:3000
```

### Variables de entorno

| Variable | Para qué | Dónde |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` | local + Vercel |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | clave pública (anon) | local + Vercel |
| `SUPABASE_SERVICE_ROLE_KEY` | clave secreta del servidor (nunca al navegador) | local + Vercel |
| `SUPABASE_DB_PASSWORD` | solo para `npm run db:push` | solo local |
| `ANTHROPIC_API_KEY` | agente consolidador y constructor | local + Vercel |
| `ANTHROPIC_MODEL` | por defecto `claude-sonnet-5-5` | local + Vercel |
| `AI_MONTHLY_BUDGET_USD` | tope de gasto mensual de IA (por defecto 20) | local + Vercel |
| `AI_MOCK` | `1` = agentes simulados, sin costo | local + Vercel |
| `RESEND_API_KEY` / `EMAIL_FROM` | envío de correos (`EMAIL_FROM` = remitente de tu dominio verificado) | local + Vercel |
| `EMAIL_DRY_RUN` | `true` = los correos se registran y se muestran en pantalla, no se envían | local + Vercel |
| `OWNER_EMAILS` | correos de propietario, separados por coma | local + Vercel |
| `NEXT_PUBLIC_APP_URL` | URL pública (para enlaces en correos) | local + Vercel |
| `CRON_SECRET` | cadena larga aleatoria que protege `/api/cron/daily` | Vercel |

## 2. Base de datos (Supabase)

- Migraciones en `supabase/migrations/`. `npm run db:push` las aplica a tu proyecto usando `SUPABASE_DB_PASSWORD`. También puedes pegar cada `.sql`, en orden, en Supabase → SQL Editor.
- Todo está aislado por `venture_id` con RLS. Las acciones privilegiadas (publicar matriz, cerrar fase, aprobar ingresos…) son funciones SQL que verifican el rol.
- **Respuestas ciegas:** nadie lee respuestas ajenas hasta que se publica la matriz. El Consolidador las ve solo después de pulsar *Consolidar*, que se habilita cuando todos enviaron o venció el plazo, para revisar la propuesta antes de publicar.

### Supabase Auth (obligatorio)

1. **Authentication → URL Configuration:** *Site URL* = tu URL de Vercel; en *Redirect URLs* agrega `https://TU-URL/**` y `http://localhost:3000/**`.
2. **Authentication → SMTP Settings:** conecta Resend (host `smtp.resend.com`, puerto 465, usuario `resend`, contraseña = tu `RESEND_API_KEY`). Sin SMTP propio, Supabase limita los correos de acceso a unos pocos por hora.
3. **Authentication → Email Templates → Magic Link:** usa un enlace que funcione en cualquier dispositivo y muestra el código:

```html
<h2>Tu acceso a Working Backwards</h2>
<p>Tu código: <strong>{{ .Token }}</strong></p>
<p><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/">O entra con este enlace</a></p>
```

## 3. Primer propietario

1. Pon tu correo en `OWNER_EMAILS`.
2. Entra en `/login` con ese correo. Verás **Mis ideas** vacío, con **+ Nueva idea de negocio** y **Zona de pruebas**.

## 4. Despliegue en Vercel

1. Vercel → Add New → Project → importa el repositorio.
2. En Environment Variables pega todas las variables de la tabla, salvo `SUPABASE_DB_PASSWORD`. Deja `EMAIL_DRY_RUN=true` hasta terminar las pruebas.
3. Deploy. Copia la URL, ponla en `NEXT_PUBLIC_APP_URL` y en Supabase → URL Configuration, y vuelve a desplegar.
4. **Cron:** `vercel.json` programa `/api/cron/daily` una vez al día (recordatorios de entrega a 72/48/24 h y tareas por vencer). Vercel envía `Authorization: Bearer $CRON_SECRET`. Revísalo en Settings → Cron Jobs.
5. **Resend:** verifica tu dominio y define `EMAIL_FROM="Working Backwards <avisos@tudominio>"`. Sin dominio propio se usa el remitente de pruebas de Resend, que solo entrega a tu propio correo.

## 5. Uso

- **Crear una idea:** *+ Nueva idea de negocio* → 6 bloques → el Agente Constructor redacta la validación → vista previa editable → **Aprobar y publicar**. También puedes **cargar un paquete** `.pack.json` (portal o `npm run pack:load -- archivo.pack.json`) y exportarlo con *Exportar paquete* o `npm run pack:export -- <venture_id>`.
- **Unirse:** el enlace `/unirse/CÓDIGO` (rotable en Equipo). Los ingresos quedan pendientes hasta que el Consolidador los aprueba.
- **Reasignar roles:** Consolidador o propietario → *Equipo* → *Hacer Consolidador / Facilitador / Socio*. El titular anterior de un puesto único pasa a Socio.
- **Ciclo de cada fase:** cronograma progresivo (solo la fase abierta lleva fecha límite y reunión) → respuestas ciegas → consolidación (acuerdos, desacuerdos, desconocimiento y una tarea propuesta por pendiente con medio, pasos, criterio de cierre, responsable y fecha tentativa; lo que todos marcaron [D] no genera tarea; [D] mezclado con [C]/[H]/[P] queda "en disputa" y va primero en la agenda) → reunión (las tareas se confirman, una por una o *Crear todas*) → **Cerrar reunión**: tareas con responsable y fecha y siguiente reunión (de validación con ronda corta si quedan pendientes; si no, la de la fase siguiente). Una tarea se marca hecha solo con resultado y evidencia. Las dudas de la Preparación se responden en el camino: en cada consolidación Claude propone respuestas citadas para las que los datos confirmados ya resuelven, el Consolidador las confirma y quien las planteó recibe un correo. En la Fase 1 Claude propone el comunicado consolidado v1; en la Fase 5, el **Informe final** con la recomendación GO / AJUSTAR / NO-GO (el equipo decide). Detalle en `docs/spec/MANUAL_POR_ROL.md`.
- **Agentes de IA:** *Consolidar con Claude* corre por pasos (reanudable) y deja una propuesta. Todo queda como “Propuesto por Claude” hasta que una persona lo confirma. *Consolidar sin IA* hace el mismo cálculo determinista sin costo. Costo y tokens quedan en `ai_runs` / `builder_runs`.

## 6. Probar con 3 correos y reiniciar

- Guía en la app: **Zona de pruebas → Cómo probar los 3 roles** (alias `tu+consolidador@gmail.com`, 3 ventanas privadas).
- `npm run seed:demo` crea una idea de prueba ficticia con 3 participantes de ejemplo, y tú como Socio, con la matriz publicada.
- Reinicio: **Zona de pruebas → Eliminar ideas de prueba**, o `npm run reset:data` (ver [`docs/RESET.md`](docs/RESET.md)).

## 7. Pruebas

```bash
npm test             # unitarias (validaciones, estados, puertas, fechas ≥48 h, paquetes, constructor) + RLS en PGlite
npx playwright test  # E2E contra el Supabase de .env.local (usa Chrome instalado)
npm run lint && npm run build
```

Las pruebas E2E crean sus propias ideas y cuentas (`wb-e2e-…@example.com`) y borran **solo esas** al terminar. El paso que prueba “Eliminar ideas de prueba” borra todas las ideas de prueba de la base, así que solo corre con `E2E_ALLOW_GLOBAL_RESET=1`, y únicamente contra una base desechable, nunca contra la que usas para probar a mano.

## 8. Scripts

| Script | Qué hace |
|---|---|
| `npm run db:push` | aplica migraciones a Supabase |
| `npm run pack:load -- f.pack.json [--test] [--owner correo]` | carga un paquete como borrador |
| `npm run pack:export -- <venture_id> [salida]` | exporta una idea como paquete |
| `npm run seed:demo` | crea la idea de demostración (prueba) |
| `npm run reset:data -- …` | reinicio de datos (ver `docs/RESET.md`) |

## Seguridad y privacidad

- Claves solo en el servidor; `SUPABASE_SERVICE_ROLE_KEY` y `ANTHROPIC_API_KEY` nunca llegan al navegador.
- RLS en todas las tablas. Funciones con verificación de rol para cada acción privilegiada.
- No se registran textos de respuestas en los logs. Las rutas de IA tienen límite de frecuencia y tope de gasto mensual.
- Los textos de los participantes se envían a Claude como **datos**, no como instrucciones. Cada hallazgo debe citar texto real; las citas que no existen se descartan.
