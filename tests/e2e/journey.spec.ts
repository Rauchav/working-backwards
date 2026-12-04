import { expect, test } from "@playwright/test";
import { buildTemplateContent } from "@/method/template-content";
import { createVentureFromPack } from "@/lib/content";
import { admin, deleteVenture, ensureUser, loginAs, onboard } from "./helpers";

const OWNER = (process.env.OWNER_EMAILS ?? "").split(",")[0].trim();
const FACI = "wb-e2e-facilitador@example.com";
const SOCIO = "wb-e2e-socio@example.com";
let ventureId = "";

test.afterAll(async () => {
  if (ventureId) await deleteVenture(ventureId, [FACI, SOCIO]);
});

test("recorrido: publicar → onboarding de 3 roles → abrir Preparación", async ({ browser }) => {
  const ownerId = await ensureUser(OWNER);
  const brief = { name: "E2E Idea de prueba" };
  ({ ventureId } = await createVentureFromPack(admin(), ownerId, {
    format: "working-backwards.pack", schema_version: 1, venture: { name: brief.name, brief, theme: {} }, content: buildTemplateContent(brief),
  }, { isTest: true }));

  // owner approves the preview
  const owner = await loginAs(browser, OWNER, `/ideas/${ventureId}/vista-previa`);
  await expect(owner.getByRole("heading", { name: "E2E Idea de prueba" })).toBeVisible();
  await owner.getByRole("button", { name: "Aprobar y publicar" }).click();
  await owner.getByRole("textbox").last().fill("APROBAR");
  await owner.getByRole("button", { name: "Aprobar y publicar" }).click();
  await expect(owner.getByText("Contenido publicado")).toBeVisible();
  const { data: v } = await admin().from("ventures").select("join_code").eq("id", ventureId).single();

  // owner joins as Consolidator
  await owner.goto(`/unirse/${v!.join_code}`);
  await owner.getByRole("button", { name: "Pedir ingreso" }).click();
  await owner.waitForURL(/bienvenida/);
  await onboard(owner, ventureId, { name: "Owner Consolidador", role: "Consolidador" });

  // calendar
  await owner.goto(`/i/${ventureId}/calendario`);
  await owner.getByRole("button", { name: /Sugerir fechas/ }).click();
  await owner.getByLabel("Mínimo de participantes comprometidos para abrir").fill("3");
  await owner.getByRole("button", { name: "Guardar calendario" }).click();
  await expect(owner.getByText("Calendario guardado")).toBeVisible();

  // two more participants
  const people: Record<string, import("@playwright/test").Page> = { owner };
  for (const [email, name, role] of [[FACI, "Fabiola Facilitadora", "Facilitador"], [SOCIO, "Samuel Socio", "Socio"]] as const) {
    const p = await loginAs(browser, email, `/unirse/${v!.join_code}`);
    people[role] = p;
    await p.getByRole("button", { name: "Pedir ingreso" }).click();
    await p.waitForURL(/bienvenida/);
    await onboard(p, ventureId, { name, role });
    await p.goto(`/i/${ventureId}`);
    await expect(p.getByText("Tu ingreso está pendiente de aprobación")).toBeVisible();
    // pending member sees no content
    const { count } = await admin().from("venture_members").select("*", { count: "exact", head: true }).eq("venture_id", ventureId);
    expect(count).toBeGreaterThan(1);
  }

  // consolidator approves and opens Preparation
  await owner.goto(`/i/${ventureId}/equipo`);
  for (let i = 0; i < 2; i++) await owner.getByRole("button", { name: "✔ Aprobar" }).first().click();
  await expect(owner.getByRole("button", { name: "✔ Aprobar" })).toHaveCount(0);
  await owner.getByRole("button", { name: "Abrir Preparación" }).click();
  await owner.goto(`/i/${ventureId}`);
  await expect(owner.getByText("Responde la Preparación")).toBeVisible();
  await owner.screenshot({ path: "test-results/mapa-consolidador.png", fullPage: true });

  // ── answer wizard: live validations ──
  await owner.getByRole("link", { name: "Responder ahora" }).click();
  await owner.getByRole("button", { name: "Empezar" }).click();
  await expect(owner.getByRole("heading", { name: "Puntos no claros de los documentos" })).toBeVisible(); // Preparation block first
  await owner.getByRole("button", { name: "Siguiente →" }).click();
  await owner.getByLabel("Tu respuesta").fill("El ticket promedio es 25");
  await owner.getByRole("button", { name: /\[C\] Comprobado/ }).click();
  await owner.getByLabel(/Evidencia o fuente/).fill("Modelo financiero v2");
  await expect(owner.getByText(/no comprueba nada/)).toBeVisible();
  await expect(owner.getByText(/Cifra sin unidad/)).toBeVisible();
  await owner.getByLabel("Tu respuesta").fill("El ticket promedio es 25 USD por pedido");
  await owner.getByRole("button", { name: /\[H\] Hipótesis/ }).click();
  await expect(owner.getByText(/exige escribir el dato pendiente/)).toBeVisible();
  await owner.getByLabel(/Dato pendiente/).fill("Validar con 10 clientes");
  await expect(owner.getByText(/exige escribir el dato pendiente/)).toHaveCount(0);
  await expect(owner.getByText("✔ Guardado")).toBeVisible();
  await owner.screenshot({ path: "test-results/pregunta.png", fullPage: true });

  // everyone fills the rest with sample answers and submits
  for (const p of Object.values(people)) {
    await p.goto(`/i/${ventureId}/fase/0`);
    await p.getByRole("button", { name: /Rellenar con respuestas de ejemplo/ }).click();
    await expect(p.getByText(/^(\d+)\/\1 respondidas/)).toBeVisible();
    const steps = Number((await p.getByText(/paso 1 de \d+/).textContent())!.match(/de (\d+)/)![1]);
    for (let i = 1; i < steps; i++) await p.getByRole("button", { name: i === 1 ? "Empezar" : "Siguiente →" }).click();
    await p.getByRole("button", { name: "Enviar mis respuestas" }).click();
    await p.getByRole("button", { name: "Sí, enviar" }).click();
    await expect(p.getByText("✔ Enviaste tus respuestas")).toBeVisible();
  }

  const faci = people["Facilitador"], socio = people["Socio"];

  // ── Preparation: consolidate with Claude (mock), publish, meeting, close (no gate items) ──
  await owner.goto(`/i/${ventureId}/fase/0/panel`);
  await owner.getByRole("button", { name: "Consolidar con Claude" }).click();
  await expect(owner.getByText("Revisión en orden")).toBeVisible({ timeout: 60_000 });
  await expect(owner.getByText(/modo simulado/)).toBeVisible();
  for (const box of await owner.getByRole("region", { name: /Revisión en orden/ }).getByRole("checkbox").all()) { await box.check(); await owner.waitForTimeout(300); }
  await owner.getByRole("button", { name: "Publicar matriz" }).click();
  await owner.getByRole("textbox").last().fill("PUBLICAR");
  await owner.getByRole("button", { name: "Publicar matriz" }).click();
  await expect(owner.getByText("Puerta y cierre")).toBeVisible();

  await faci.goto(`/i/${ventureId}/fase/0/reunion`);
  await expect(faci.getByRole("heading", { name: /Agenda/ })).toBeVisible();
  await faci.getByRole("button", { name: "Decisión" }).first().click();
  await faci.getByLabel("Acuerdo o decisión registrada").fill("Acordamos revisar los documentos en la Fase 1.");
  await faci.getByRole("button", { name: "Registrar acuerdo" }).click();
  await expect(faci.getByText("✔ Guardado")).toBeVisible();
  await faci.screenshot({ path: "test-results/reunion.png", fullPage: true });

  await owner.goto(`/i/${ventureId}/fase/0/panel`);
  await owner.getByRole("button", { name: "Cerrar Preparación" }).click();
  await expect(owner.getByText(/Estado: cerrada/)).toBeVisible();
  await owner.goto(`/i/${ventureId}`);
  await expect(owner.getByText(/Responde la Fase 1/)).toBeVisible();

  // ── Phase 1: blind rule, fill everyone, manual consolidation, gate ──
  await owner.goto(`/i/${ventureId}/fase/1/panel`);
  await owner.getByRole("button", { name: "Rellenar y enviar a todos con ejemplos" }).click();
  await expect(owner.getByText("✔ Enviado").first()).toBeVisible();
  await faci.goto(`/i/${ventureId}/fase/1/matriz`);
  await expect(faci.getByText(/aún no está publicada/)).toBeVisible(); // blind before publishing
  await socio.goto(`/i/${ventureId}/fase/1/panel`);
  await expect(socio).toHaveURL(/\/matriz$/); // a Socio has no panel

  await owner.reload();
  await owner.getByRole("button", { name: "Consolidar sin IA" }).click();
  await expect(owner.getByText("Revisión en orden")).toBeVisible();
  await owner.getByRole("button", { name: "Publicar matriz" }).click();
  await owner.getByRole("textbox").last().fill("PUBLICAR");
  await owner.getByRole("button", { name: "Publicar matriz" }).click();
  await expect(owner.getByText("Puerta y cierre")).toBeVisible();

  for (const [p, accept] of [[owner, true], [faci, true], [socio, false]] as const) {
    await p.goto(`/i/${ventureId}/fase/1/matriz`);
    const items = p.locator("#puerta li");
    const n = await items.count();
    for (let i = 0; i < n; i++) {
      if (accept) await items.nth(i).getByRole("button", { name: "☑ Acepto" }).click();
      else { await items.nth(i).getByRole("textbox").fill("Falta validar con clientes"); await items.nth(i).getByRole("button", { name: "☐ No acepto aún" }).click(); }
      await p.waitForTimeout(400);
    }
  }
  await socio.screenshot({ path: "test-results/matriz.png", fullPage: true });
  await owner.goto(`/i/${ventureId}/fase/1/panel`);
  await owner.getByRole("button", { name: "Cerrar Fase 1" }).click();
  await expect(owner.getByText(/Aún no todos aceptaron/)).toBeVisible();

  await socio.goto(`/i/${ventureId}/fase/1/matriz`);
  const items = socio.locator("#puerta li");
  for (let i = 0; i < (await items.count()); i++) { await items.nth(i).getByRole("button", { name: "☑ Acepto" }).click(); await socio.waitForTimeout(400); }
  await expect(socio.locator("#puerta").getByText(/falta \(/)).toHaveCount(0);
  await owner.reload();
  await owner.getByRole("button", { name: "Cerrar Fase 1" }).click();
  await expect(owner.getByText(/Estado: cerrada/)).toBeVisible();
  await owner.goto(`/i/${ventureId}`);
  await expect(owner.getByText(/Responde la Fase 2/)).toBeVisible();
  await owner.goto(`/i/${ventureId}/fase/1/acta`);
  await expect(owner.getByRole("heading", { name: /Fase 1/ })).toBeVisible();

  // ── reset from the portal ──
  // "Eliminar ideas de prueba" deletes EVERY test idea in the database, including the owner's manual tests.
  // Only run it against a disposable database (E2E_ALLOW_GLOBAL_RESET=1); otherwise afterAll deletes just this idea.
  if (process.env.E2E_ALLOW_GLOBAL_RESET === "1") {
    await owner.goto("/zona-de-pruebas");
    await owner.getByRole("button", { name: "Eliminar ideas de prueba" }).click();
    await owner.getByRole("textbox").last().fill("ELIMINAR PRUEBAS");
    await owner.getByRole("button", { name: "Eliminar ideas de prueba" }).click();
    await expect(owner.getByText(/No hay ideas de prueba/)).toBeVisible({ timeout: 60_000 });
    const { count } = await admin().from("ventures").select("*", { count: "exact", head: true }).eq("id", ventureId);
    expect(count).toBe(0);
    const { data: users } = await admin().auth.admin.listUsers({ perPage: 1000 });
    expect(users.users.some((u) => u.email === FACI || u.email === SOCIO)).toBe(false);
    expect(users.users.some((u) => u.email === OWNER)).toBe(true);
    ventureId = "";
  }
});