import type { Browser, Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

export const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

export async function ensureUser(email: string) {
  const db = admin();
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
  if (u) return u.id;
  const { data: created, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  return created.user.id;
}

/** Signs in without an inbox: admin-generated magic link → /auth/confirm. */
export async function loginAs(browser: Browser, email: string, next = "/"): Promise<Page> {
  await ensureUser(email);
  const { data, error } = await admin().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`/auth/confirm?token_hash=${data.properties.hashed_token}&type=magiclink&next=${encodeURIComponent(next)}`);
  return page;
}

export async function onboard(page: Page, ventureId: string, o: { name: string; role: "Consolidador" | "Facilitador" | "Socio" }) {
  await page.goto(`/i/${ventureId}/bienvenida`);
  await page.getByLabel("Nombre completo").fill(o.name);
  await page.getByLabel("WhatsApp (con código de país)").fill("+591 70000000");
  await page.getByLabel("Ciudad").fill("La Paz");
  await page.getByRole("button", { name: "Guardar y continuar" }).click();
  await page.getByRole("button", { name: `Elegir ${o.role}` }).click();
  for (let i = 0; i < 5; i++) await page.getByRole("button", { name: "Continuar" }).click();
  // quiz: correct answers are option index 1, 2, 0
  await page.getByRole("group", { name: /^1\./ }).getByLabel("[H] Hipótesis, con el modelo como fuente").check();
  await page.getByRole("group", { name: /^2\./ }).getByLabel("Respondo [P] y anoto el dato pendiente").check();
  await page.getByRole("group", { name: /^3\./ }).getByLabel("[D] Decisión").check();
  await page.getByRole("button", { name: "Revisar respuestas" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Continuar" }).click(); // tasks
  await page.getByRole("button", { name: "Acepto el cronograma" }).click();
  await page.getByRole("heading", { name: "Compromiso" }).waitFor();
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByLabel(/Escribe tu nombre completo/).fill(o.name);
  await page.getByRole("button", { name: "Me comprometo" }).click();
  await page.getByText("¡Compromiso registrado!").waitFor();
}

export async function deleteVenture(id: string, emails: string[]) {
  const db = admin();
  await db.from("ventures").delete().eq("id", id);
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  for (const u of data.users.filter((x) => emails.includes(x.email ?? ""))) await db.auth.admin.deleteUser(u.id);
}

/** "Cerrar reunión" without pending items: schedule the next phase (deadline in 5 days, meeting in 8) and close. */
export async function closeMeeting(page: import("@playwright/test").Page, next: string) {
  const sec = page.locator("section", { has: page.getByRole("heading", { name: "Cerrar reunión" }) });
  const radio = sec.getByRole("radio", { name: `Abrir la ${next}` });
  if (await radio.count()) await radio.click();
  const local = (days: number) => { const d = new Date(Date.now() + days * 86400_000); d.setHours(19, 0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const inputs = sec.locator('input[type="datetime-local"]');
  await inputs.nth(0).fill(local(5));
  await inputs.nth(1).fill(local(8));
  await sec.getByRole("button", { name: /Cerrar reunión y cerrar/ }).click();
}
