# Reinicio de datos

Este procedimiento borra datos de la plataforma sin tocar el esquema de la base, el código, las plantillas del método ni las cuentas de propietario (`OWNER_EMAILS`).

## Qué se borra y qué se conserva

| | Solo ideas de prueba (`--only-tests`) | Todo (`--all`) |
|---|---|---|
| Ideas | Solo las marcadas “Es una prueba” (`is_test`) | Todas |
| Respuestas, matrices, tareas, votos, correos registrados, corridas de IA | De esas ideas | Todas |
| Archivos de Storage (referencias, evidencias, logos) | De esas ideas | Todos los de las ideas |
| Cuentas de usuario | Solo las que pertenecen **únicamente** a ideas de prueba | Todas las que no están en `OWNER_EMAILS` |
| Esquema, código, migraciones, plantillas del método | Se conservan | Se conservan |
| Cuentas de `OWNER_EMAILS` | Se conservan | Se conservan |

Cada reinicio queda registrado en `audit_log` (`reset.tests` o `reset.all`).

## Opción A: desde el portal (solo pruebas)

1. Entra con tu correo de propietario → **Zona de pruebas**.
2. Revisa el conteo (ideas, archivos, cuentas).
3. Pulsa **Eliminar ideas de prueba**, escribe `ELIMINAR PRUEBAS` y confirma.

## Opción B: por terminal (o pidiéndoselo a Claude Code)

Pídele a Claude Code: *“Lee docs/RESET.md y ejecuta el reinicio completo con respaldo”*. Claude Code debe:

```bash
# 1. Solo contar (no borra nada)
npm run reset:data -- --all --dry-run

# 2. Reinicio completo: pide escribir "BORRAR TODO" y respalda por defecto en backups/
npm run reset:data -- --all --backup
#    (sin terminal interactiva: --confirm "BORRAR TODO")

# Solo ideas de prueba, con respaldo
npm run reset:data -- --only-tests --backup
```

- `--dry-run`: muestra qué se borraría.
- `--backup`: exporta antes un JSON con todas las filas, perfiles y la lista de archivos a `backups/`. Con `--all` el respaldo es automático (desactívalo solo con `--no-backup`).
- La carpeta `backups/` está en `.gitignore`: contiene datos personales, **no la subas**.

## Cómo verificar que quedó vacío

1. `npm run reset:data -- --all --dry-run` debe mostrar `Ideas: 0`.
2. En la app, “Mis ideas” aparece vacío con la tarjeta “Crea tu primera idea de negocio”.
3. (Opcional) En Supabase → Table Editor, `ventures` no tiene filas.

## Arranque del primer uso real

1. Asegúrate de que `EMAIL_DRY_RUN=false` en Vercel si quieres que los correos se envíen de verdad.
2. Entra con tu correo de propietario → **+ Nueva idea de negocio** (sin marcar “Es una prueba”), o carga un paquete `.pack.json`.
3. Revisa la vista previa y pulsa **Aprobar y publicar**.
4. En la idea, pulsa **Unirme a la idea**, completa tu bienvenida y elige **Consolidador**.
5. Define el calendario (Equipo → Calendario), comparte el enlace de invitación y aprueba a tus socios.
6. Cuando estén comprometidos, pulsa **Abrir Preparación**.

## Restablecer el paquete inicial

El contenido de la primera idea está aislado en `docs/groupal-default/README_GROUPAL_INICIAL.md`. Solo se usa si lo pides expresamente (por ejemplo: *“Restablece el proyecto inicial Groupal”*). El código de la app no lo menciona.
