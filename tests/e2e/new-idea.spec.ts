import { expect, test } from "@playwright/test";
import { admin, deleteVenture, loginAs } from "./helpers";

const OWNER = (process.env.OWNER_EMAILS ?? "").split(",")[0].trim();
let ventureId = "";
test.afterAll(async () => { if (ventureId) await deleteVenture(ventureId, []); });

test("asistente de 6 bloques → constructor (simulado) → vista previa editable", async ({ browser }) => {
  const page = await loginAs(browser, OWNER, "/ideas/nueva");
  await page.evaluate(() => localStorage.removeItem("wb-new-idea-draft"));
  await page.reload();
  await page.getByRole("button", { name: "Siguiente →" }).click();
  await expect(page.getByText(/Completa: ¿Cómo se llamará el negocio\?/)).toBeVisible();
  await page.getByLabel(/¿Cómo se llamará el negocio\?/).fill("E2E Huerto Urbano");
  await page.getByLabel(/Descripción en una frase/).fill("Es un servicio que instala huertos en balcones para familias urbanas.");
  await page.getByLabel(/Tipo de negocio/).selectOption("Servicio profesional");
  for (const name of [/Modelo base que NO se discute/, /Lo que SÍ se evalúa/]) {
    await page.locator("div").filter({ has: page.getByLabel(name) }).last().getByRole("button", { name: "No sé" }).click();
  }
  await page.getByRole("button", { name: "Siguiente →" }).click();
  for (const l of [/Actores del modelo/, /País y ciudad/, /Moneda principal/, /Idioma de los documentos/]) await page.getByLabel(l).fill("no sé");
  await page.getByRole("button", { name: "Siguiente →" }).click();
  await page.getByLabel(/Variables de la hoja/).fill("Ticket por instalación\nCosto de materiales");
  await page.getByRole("button", { name: "Siguiente →" }).click();
  await page.getByRole("button", { name: "Siguiente →" }).click();
  await page.getByLabel(/Quién será el Consolidador/).fill("Yo");
  await page.getByLabel(/Quién será el Facilitador/).fill("Socia");
  await page.getByLabel(/Fecha de inicio/).fill("2027-01-04");
  await page.getByLabel(/Día y hora habitual/).fill("Jueves 19:00");
  await page.getByRole("button", { name: "Siguiente →" }).click();
  await page.getByLabel(/Es una prueba/).check();
  await page.getByRole("button", { name: "Crear y redactar la validación" }).click();
  await expect(page).toHaveURL(/vista-previa/, { timeout: 90_000 });
  ventureId = page.url().split("/ideas/")[1].split("/")[0];
  await expect(page.getByRole("heading", { name: "E2E Huerto Urbano" })).toBeVisible();
  await expect(page.getByText(/Filas: Ticket por instalación · Costo de materiales/)).toBeVisible();
  // edit a question in the draft
  await page.getByRole("button", { name: "Editar" }).nth(1).click();
  await page.locator("form textarea").first().fill("¿Qué familias urbanas tienen balcón y tiempo para un huerto?");
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByText("¿Qué familias urbanas tienen balcón y tiempo para un huerto?")).toBeVisible();
  const { data } = await admin().from("ventures").select("is_test, status").eq("id", ventureId).single();
  expect(data).toEqual({ is_test: true, status: "draft" });
  await page.screenshot({ path: "test-results/vista-previa.png" });
});
