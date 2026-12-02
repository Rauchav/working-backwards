# Lista de inputs para validar una idea de negocio

Esta lista es lo que el **portal de administración** pide en el asistente "Nueva idea de negocio" (6 bloques) y lo que Claude usa para construir **toda la validación de esa idea**. La idea que se ingresa es la **única** protagonista: su nombre, su lenguaje, sus preguntas, sus puertas, sus tablas y sus resultados. La plataforma no mezcla ni compara una idea con otra.

Marca con (*) lo obligatorio. Lo que no sepas, escribe "no sé": el agente lo tratará como pendiente y formulará preguntas para investigarlo.

## Bloque 1 · La idea
1. (*) **¿Cómo se llamará el negocio?** Ese nombre se usa en toda la plataforma: títulos, comunicado de prensa, preguntas, correos, tablas y resultados.
2. (*) Descripción en una frase: "Es una plataforma/servicio/producto que ___ para ___".
3. (*) Tipo de negocio: marketplace de dos lados · software por suscripción (SaaS, Software as a Service) · comercio minorista · servicio profesional · producto físico propio · fintech (tecnología financiera) · educación · otro (explica).
4. (*) **Modelo base que NO se discute**: la esencia que ya está decidida y no se pone en duda durante la evaluación.
5. (*) **Lo que SÍ se evalúa**: qué cliente o segmento, qué ofertas o categorías primero, qué condiciones, cuánto cobrar, cuánto capital.
6. Estado actual: solo idea / prototipo / ya vende (cuánto y a quién).

## Bloque 2 · Actores y mercado
7. (*) Actores del modelo y su función (por ejemplo: quién compra, quién vende, quién opera). Pueden ser 1, 2 o 3.
8. (*) País y ciudad(es) del mercado inicial; moneda principal (Bs, USD, EUR…) e idioma de los documentos.
9. Cliente objetivo que imaginas hoy (aunque sea una hipótesis).
10. Competidores y alternativas que ya conoces (nombres y enlaces).
11. Horizonte del comunicado de prensa futuro (por defecto, 12 a 18 meses).

## Bloque 3 · Negocio y números
12. Cómo piensas ganar dinero (comisión, suscripción, margen, publicidad, otro) y quién paga.
13. Variables de la **hoja de unidad económica** que aplican a tu negocio (ticket o precio, margen, costos variables por venta, costo de adquisición de clientes, costos fijos, etc.). Agrega o quita.
14. Documentos de referencia: modelo financiero, plan de negocio, observaciones de terceros. Sube los archivos o pega los datos clave. (Las cifras de proyecciones se tratan como hipótesis, no como evidencia.)
15. Capital que crees necesitar y para qué (aunque sea un rango).

## Bloque 4 · Regulación y operación
16. Sector regulado o permisos probables (financiero, salud, alimentos, transporte, datos personales, impuestos, protección al consumidor).
17. Pagos, entrega o logística y posventa: qué involucra el modelo y qué crees que tercerizarías.
18. Capacidades que ya tienes y las que faltan (tecnología, equipo, alianzas).

## Bloque 5 · Participantes y calendario
19. (*) Número de participantes (mínimo 2, recomendado 3 a 5). Los nombres y correos se completan cuando cada uno entra con el enlace de invitación.
20. (*) Quién será el **Consolidador** (administrador de la idea) y quién el **Facilitador** de reuniones. Los demás son **Socios**. Cada participante elige su rol al entrar; el Consolidador puede reasignar.
21. (*) Calendario: fecha de inicio, duración sugerida por fase (por defecto 1 semana), día y hora habitual de reunión, enlace de videollamada. (El Consolidador lo confirma en su onboarding.)
22. Idioma de la interfaz (por defecto español).

## Bloque 6 · Identidad visual (opcional)
23. Logotipo (SVG o PNG), color principal, color de acento y tipografía. Si no se da, se usa el tema base de la plataforma y el texto "Working Backwards".
24. Términos del glosario propios de tu idea (siglas, jerga del sector).

---
## Qué hace Claude con estos inputs (agente "Constructor de la validación")
1. Toma el **esqueleto del método Working Backwards** (el mismo para cualquier idea): Preparación, 5 fases, 4 puertas, decisión final; tipos de bloque (comunicado de prensa, flujo de punta a punta, hoja de unidad económica, registro de riesgos, hipótesis con kill criterion, plan hacia atrás, scorecard).
2. Con tus inputs **redacta el contenido completo de tu validación**: comunicado de prensa guiado con el nombre de tu negocio, las preguntas de cada fase (con su sección, por qué importa y ejemplos Bien/Mal), las casillas de cada puerta, la hoja de unidad económica con tus variables, los criterios del scorecard y el glosario.
3. Te muestra **una vista previa completa y editable** de todo ese contenido. Tú lo revisas, cambias lo que quieras (agregar, quitar o reescribir preguntas) y **apruebas**. Nada se publica ni se invita a nadie sin tu aprobación.
4. Una vez publicado, el contenido queda **fijo para esa idea** (versionado); si necesitas cambios, se crea una versión nueva con motivo registrado.
5. No inventa datos de mercado: lo que no sabe lo convierte en pregunta o tarea.
6. Además de crearla con el asistente, una idea puede cargarse desde un **paquete de contenido** ya preparado (archivo `.pack.json`) y exportarse como paquete al terminar.
