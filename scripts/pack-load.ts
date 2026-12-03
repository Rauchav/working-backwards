// npm run pack:load -- ruta/archivo.pack.json [--owner correo] [--test]
// Loads a content pack as a DRAFT idea. The owner reviews and approves it in the portal (nothing is published here).
import { readFileSync } from "node:fs";
import { parsePack } from "@/method/pack";
import { createVentureFromPack } from "@/lib/content";
import { admin, arg, findOrCreateUser, flag, ownerEmails, positional } from "./_admin";

async function main() {
  const [file] = positional();
  if (!file) throw new Error("Uso: npm run pack:load -- ruta/archivo.pack.json [--owner correo] [--test]");
  const parsed = parsePack(JSON.parse(readFileSync(file, "utf8")));
  if (!parsed.ok) {
    console.error("El paquete no es válido:\n- " + parsed.errors.join("\n- "));
    process.exit(1);
  }
  const ownerEmail = arg("owner") ?? ownerEmails()[0];
  if (!ownerEmail) throw new Error("Indica --owner o define OWNER_EMAILS en .env.local");
  const db = admin();
  const ownerId = await findOrCreateUser(ownerEmail, db);
  const { ventureId } = await createVentureFromPack(db, ownerId, parsed.pack, { isTest: flag("test") });
  const c = parsed.pack.content;
  console.log(`✔ Idea "${parsed.pack.venture.name}" cargada como borrador (${c.questions.length} preguntas, ${c.gate_items.length} casillas de puerta, ${c.blocks.length} bloques).`);
  console.log(`  Revísala y apruébala en: ${process.env.NEXT_PUBLIC_APP_URL ?? ""}/ideas/${ventureId}/vista-previa`);
}
main().catch((e) => { console.error("✖", e.message); process.exit(1); });
