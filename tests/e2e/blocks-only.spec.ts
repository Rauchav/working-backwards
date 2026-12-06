import { expect, test } from "@playwright/test";
import { buildTemplateContent } from "@/method/template-content";
import { createVentureFromPack } from "@/lib/content";
import { suggestSchedule } from "@/lib/schedule";
import { admin, closeMeeting, deleteVenture, ensureUser, loginAs } from "./helpers";

const OWNER = (process.env.OWNER_EMAILS ?? "").split(",")[0].trim();
const OTHERS = ["wb-e2e-b1@example.com", "wb-e2e-b2@example.com"];
let ventureId = "";
test.afterAll(async () => { if (ventureId) await deleteVenture(ventureId, OTHERS); });

test("fase solo con bloques: consolidar → publicar → reunión → acta → cerrar", async ({ browser }) => {
  const db = admin();
  const ownerId = await ensureUser(OWNER);
  const content = buildTemplateContent({ name: "E2E Solo bloques" });
  content.questions = content.questions.filter((q) => q.phase_number !== 0); // Preparation = only the table block
  let versionId: string;
  ({ ventureId, versionId } = await createVentureFromPack(db, ownerId, { format: "working-backwards.pack", schema_version: 1, venture: { name: "E2E Solo bloques", brief: {}, theme: {} }, content }, { isTest: true }));
  await db.from("venture_content_versions").update({ status: "published" }).eq("id", versionId);
  await db.from("ventures").update({ status: "published", content_version_id: versionId, join_code: "E2EBLK01" }).eq("id", ventureId);
  await db.from("venture_phases").insert(suggestSchedule(new Date(), 1).map((x) => ({ venture_id: ventureId, ...x, status: x.phase_number === 0 ? "open" : "locked" })));
  const now = new Date().toISOString();
  const people = [[ownerId, "Owner Consolidador", "consolidator"], [await ensureUser(OTHERS[0]), "Bea Facilitadora", "facilitator"], [await ensureUser(OTHERS[1]), "Beto Socio", "partner"]];
  await db.from("venture_members").insert(people.map(([user_id, full_name, role]) => ({ venture_id: ventureId, user_id, full_name, role, status: "active", committed_at: now, onboarding_step: 7 })));

  const page = await loginAs(browser, OWNER, `/i/${ventureId}/fase/0/panel`);
  await expect(page.getByText(/Esta fase solo tiene bloques, no hay preguntas que consolidar/)).toBeVisible();
  await page.getByRole("button", { name: "Rellenar y enviar a todos con ejemplos" }).click();
  await expect(page.getByText("✔ Enviado").first()).toBeVisible();
  await page.getByRole("button", { name: "Consolidar sin IA" }).click();
  await expect(page.getByRole("heading", { name: "4. Publicar la matriz" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "3. Revisión en orden" })).toBeVisible();
  await page.getByRole("region", { name: /Revisión en orden/ }).getByRole("checkbox").first().check();
  await page.getByRole("button", { name: "Publicar matriz" }).click();
  await page.getByRole("textbox").last().fill("PUBLICAR");
  await page.getByRole("button", { name: "Publicar matriz" }).click();
  await expect(page.getByText("Puerta y cierre")).toBeVisible();
  await expect(page.getByText(/no tiene casillas de puerta/)).toBeVisible();

  await expect(page.getByRole("heading", { name: "Resumen consolidado de los bloques" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Tareas propuestas/ })).toBeVisible();
  await page.getByLabel("Responsable").first().selectOption({ index: 1 });
  await page.getByRole("button", { name: "Confirmar esta" }).first().click();
  await expect(page.getByText(/✔ 1 tarea\(s\) creada/)).toBeVisible();
  const { data: tasks } = await db.from("tasks").select("title, due_date, question_id").eq("venture_id", ventureId);
  expect(tasks![0].title).toMatch(/^Aclarar:/);
  expect(tasks![0].due_date).not.toBeNull(); // tentative date by method, prefilled
  await page.goto(`/i/${ventureId}/fase/0/matriz`);
  await expect(page.getByText(/solo tiene bloques, sin preguntas/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resumen consolidado de los bloques" })).toBeVisible();
  await expect(page.getByText("Beto Socio").first()).toBeVisible();
  await page.goto(`/i/${ventureId}/fase/0/reunion`);
  await expect(page.getByRole("heading", { name: "Respuestas de los bloques" })).toBeVisible();
  await page.goto(`/i/${ventureId}/fase/0/acta`);
  await expect(page.getByRole("heading", { name: "Bloques" })).toBeVisible();
  const csv = await (await page.request.get(`/api/export/${ventureId}/0?format=csv`)).text();
  expect(csv).toContain("Bea Facilitadora");

  await page.goto(`/i/${ventureId}/fase/0/panel`);
  await closeMeeting(page, "Fase 1");
  await expect(page.getByText(/Estado: cerrada/)).toBeVisible();
  const { data: p1 } = await db.from("venture_phases").select("status").eq("venture_id", ventureId).eq("phase_number", 1).single();
  expect(p1!.status).toBe("open");
});
