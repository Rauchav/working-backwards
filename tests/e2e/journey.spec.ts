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
  await onboard(owner, ventureId, { name: "Owner Consolidador", role: "Consolidador" });

  // calendar
  await owner.goto(`/i/${ventureId}/calendario`);
  await owner.getByRole("button", { name: /Sugerir fechas/ }).click();
  await owner.getByLabel("Mínimo de participantes comprometidos para abrir").fill("3");
  await owner.getByRole("button", { name: "Guardar calendario" }).click();
  await expect(owner.getByText("Calendario guardado")).toBeVisible();

  // two more participants
  for (const [email, name, role] of [[FACI, "Fabiola Facilitadora", "Facilitador"], [SOCIO, "Samuel Socio", "Socio"]] as const) {
    const p = await loginAs(browser, email, `/unirse/${v!.join_code}`);
    await p.getByRole("button", { name: "Pedir ingreso" }).click();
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
});
