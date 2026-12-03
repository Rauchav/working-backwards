// npm run seed:demo — fictitious TEST idea with 3 example participants (+ you as Socio, so you can see the matrix).
// Remove with: npm run reset:data -- --only-tests
import { admin, findOrCreateUser, ownerEmails } from "./_admin";
import { createVentureFromPack } from "@/lib/content";
import { buildTemplateContent } from "@/method/template-content";
import { suggestSchedule } from "@/lib/schedule";
import { fillSample } from "@/lib/sample-fill";
import { computeDeterministic, loadPhaseData, writeProposals } from "@/lib/phase-data";

const PEOPLE = [
  { email: "demo.consolidador@example.com", name: "Carla Consolidadora (demo)", role: "consolidator" },
  { email: "demo.facilitador@example.com", name: "Fernando Facilitador (demo)", role: "facilitator" },
  { email: "demo.socio@example.com", name: "Sofía Socia (demo)", role: "partner" },
];

async function main() {
  const db = admin();
  const ownerEmail = ownerEmails()[0];
  if (!ownerEmail) throw new Error("Define OWNER_EMAILS en .env.local");
  const ownerId = await findOrCreateUser(ownerEmail, db);
  const brief = {
    name: "Lavandería Móvil (demo)",
    one_liner: "Es un servicio que recoge, lava y entrega ropa a domicilio en 48 h para hogares con poco tiempo.",
    business_type: "Servicio profesional", fixed_model: "Recojo y entrega a domicilio con lavado tercerizado.",
    to_evaluate: "Segmento inicial, precio por kg o suscripción, zonas de cobertura y capital inicial.",
    actors: "Clientes (hogares), lavanderías aliadas, repartidores.", market: "Ciudad de ejemplo", currency: "USD", language: "Español",
    unit_variables: "Ticket promedio por pedido\nCosto de lavado por kg\nCosto de transporte por pedido\nCosto de adquisición de cliente",
    participants: "3", consolidator: "Carla", facilitator: "Fernando", start_date: new Date().toISOString().slice(0, 10), phase_weeks: "1", meeting_slot: "Jueves 19:00",
  };
  const { ventureId, versionId } = await createVentureFromPack(db, ownerId, {
    format: "working-backwards.pack", schema_version: 1, venture: { name: brief.name, brief, theme: {} }, content: buildTemplateContent(brief),
  }, { isTest: true });

  // publish (as the owner would)
  await db.from("venture_content_versions").update({ status: "published", published_at: new Date().toISOString() }).eq("id", versionId);
  await db.from("ventures").update({ status: "published", content_version_id: versionId, join_code: Math.random().toString(16).slice(2, 10).toUpperCase(), min_committed: 3 }).eq("id", ventureId);
  const schedule = suggestSchedule(new Date(Date.now() - 9 * 24 * 3600_000), 1, 19);
  await db.from("venture_phases").insert(schedule.map((s) => ({ venture_id: ventureId, ...s, status: s.phase_number === 0 ? "closed" : s.phase_number === 1 ? "open" : "locked" })));

  const now = new Date().toISOString();
  const members = [...PEOPLE, { email: ownerEmail, name: "Propietario (tú)", role: "partner" }];
  for (const p of members) {
    const uid = p.email === ownerEmail ? ownerId : await findOrCreateUser(p.email, db);
    await db.from("profiles").update({ full_name: p.name }).eq("id", uid).is("full_name", null);
    await db.from("venture_members").insert({
      venture_id: ventureId, user_id: uid, role: p.role, status: "active", full_name: p.name, email: p.email, whatsapp: "+000 0000000",
      city: "Ciudad de ejemplo", timezone: "America/La_Paz", onboarding_step: 7, quiz_passed_at: now, calendar_accepted_at: now,
      committed_at: now, commitment_name: p.name,
    });
  }
  const { data: ms } = await db.from("venture_members").select("id, user_id, role").eq("venture_id", ventureId);
  await fillSample(db, ventureId, 1, (ms ?? []).map((m) => m.user_id), { submit: true });

  // consolidate (no AI) and publish the matrix of Phase 1
  const data = await loadPhaseData(db, ventureId, 1);
  const out = computeDeterministic(data, 1);
  await writeProposals(db, ventureId, 1, 1, "auto", out);
  await db.from("venture_phases").update({ status: "published", published_round: 1, matrix_published_at: now }).eq("venture_id", ventureId).eq("phase_number", 1);

  // a few tasks and gate votes
  const cons = ms!.find((m) => m.role === "consolidator")!, faci = ms!.find((m) => m.role === "facilitator")!;
  await db.from("tasks").insert(out.tasks.slice(0, 3).map((t, i) => ({
    venture_id: ventureId, phase_number: 1, title: t.title, detail: t.detail, question_id: t.question_id, source: "auto",
    assignee_member_id: i === 2 ? null : [cons.id, faci.id][i], assignee_text: i === 2 ? "Contador externo" : null,
    due_date: new Date(Date.now() + (i + 3) * 24 * 3600_000).toISOString().slice(0, 10), created_by: cons.user_id, confirmed_by: cons.user_id,
  })));
  const { data: gates } = await db.from("content_gate_items").select("id").eq("version_id", versionId).eq("phase_number", 1);
  await db.from("gate_votes").insert((gates ?? []).flatMap((g, i) => [
    { venture_id: ventureId, phase_number: 1, round: 1, gate_item_id: g.id, user_id: cons.user_id, accepted: true },
    { venture_id: ventureId, phase_number: 1, round: 1, gate_item_id: g.id, user_id: faci.user_id, accepted: i !== 0, comment: i === 0 ? "Falta acordar el segmento" : "" },
  ]));
  console.log(`✔ Idea de prueba "${brief.name}" creada con 3 participantes de ejemplo y tú como Socio.`);
  console.log(`  Ábrela en ${process.env.NEXT_PUBLIC_APP_URL ?? ""}/i/${ventureId}  ·  Bórrala con: npm run reset:data -- --only-tests`);
}
main().catch((e) => { console.error("✖", e.message); process.exit(1); });
