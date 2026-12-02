# Working Backwards

Plataforma reutilizable para validar ideas de negocio en equipo con el método Working Backwards (PR/FAQ).
(El README completo se termina en el hito 10.)

## Arranque local

```bash
npm install
cp .env.example .env.local   # completa los valores (nunca los subas al repositorio)
npm run dev                  # http://localhost:3000
```

## Base de datos (Supabase)

Las migraciones están en `supabase/migrations/`. Dos formas de aplicarlas:

- **CLI:** `npx supabase login && npx supabase link --project-ref <ref> && npx supabase db push`
- **Manual:** pega cada archivo `.sql` (en orden) en Supabase → SQL Editor → Run.

**Correo de acceso con código:** en Supabase → Authentication → Email Templates → *Magic Link*, agrega el código
para que el usuario pueda escribirlo si el enlace no le funciona:

```html
<p>Tu código: <strong>{{ .Token }}</strong></p>
<p><a href="{{ .ConfirmationURL }}">O entra con este enlace</a></p>
```

## Pruebas

```bash
npm test        # unitarias + RLS (Postgres embebido con PGlite, no necesita Docker ni Supabase)
npm run build
```
