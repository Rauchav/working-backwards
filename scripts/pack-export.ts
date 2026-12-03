// npm run pack:export -- <venture_id> [salida.pack.json]
import { writeFileSync } from "node:fs";
import { exportPack } from "@/lib/content";
import { admin, positional } from "./_admin";

async function main() {
  const [ventureId, out] = positional();
  if (!ventureId) throw new Error("Uso: npm run pack:export -- <venture_id> [salida.pack.json]");
  const pack = await exportPack(admin(), ventureId);
  const file = out ?? `${pack.venture.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.pack.json`;
  writeFileSync(file, JSON.stringify(pack, null, 2));
  console.log(`✔ Paquete exportado a ${file}`);
}
main().catch((e) => { console.error("✖", e.message); process.exit(1); });
